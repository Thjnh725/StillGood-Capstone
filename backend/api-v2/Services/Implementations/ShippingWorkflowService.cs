using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain.Shipping;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

// The one place that changes a version-2 shipment. Every action runs in a single Serializable transaction:
//   load shipment (+order) -> idempotency -> actor authorisation -> state machine -> action rules -> shipment/order/
//   attempt/history writes -> commit -> notifications. Nothing outside this class assigns TrangThaiVanChuyen.
public sealed class ShippingWorkflowService(V2DbContext db, IOrderService orders, INotificationService notifications, IConfiguration configuration, IHostEnvironment env, ILogger<ShippingWorkflowService> logger) : IShippingWorkflowService
{
    private int MaxAttempts => Math.Max(1, configuration.GetValue("Shipping:MaxDeliveryAttempts", 3));
    private int MaxActive => Math.Max(1, configuration.GetValue("Shipping:MaxActiveShipmentsPerShipper", 5));
    private static readonly string[] ActiveStatuses =
    [
        ShipmentStatus.Assigned, ShipmentStatus.PickedUp, ShipmentStatus.InTransit, ShipmentStatus.OutForDelivery,
        ShipmentStatus.DeliveryFailed, ShipmentStatus.Rescheduled, ShipmentStatus.Returning,
    ];

    private sealed record Notice(string Role, int UserId, string Event, object Data);

    // One logical command, at most DeadlockRetry.MaxAttempts tries, and ONLY for a SQL deadlock victim (1205). Every
    // try is a brand-new transaction that re-reads the shipment, order, shipper and idempotency state from the database
    // (the change tracker is cleared first, so nothing from the rolled-back try survives) and re-checks the state
    // machine, authorisation and capacity. The command (event id, actor, action, payload) is the same object every time.
    public async Task<ShipmentResult> Execute(ShipmentCommand c, CancellationToken ct)
    {
        Guard.Require(ShipmentAction.All.Contains(c.Action) && c.Action is not ShipmentAction.MarkReady and not ShipmentAction.Cancel,
            "Hành động vận chuyển không hợp lệ.", 400, "UNKNOWN_ACTION");
        try
        {
            var retries = 0;
            return await DeadlockRetry.Run(() => ExecuteOnce(c, ct), () =>
            {
                db.ChangeTracker.Clear();
                logger.LogWarning("SQL deadlock victim on shipment {MaVanDon}, action {Action}: retrying with a fresh transaction (retry {Retry} of {Max}).", c.MaVanDon, c.Action, ++retries, DeadlockRetry.MaxAttempts - 1);
            }, ct);
        }
        catch (Exception ex) when (DeadlockRetry.IsDeadlock(ex))
        {
            throw new ApiException(409, "Vận đơn đang được xử lý bởi người khác. Vui lòng thử lại.", "CONCURRENT_UPDATE");
        }
    }

    // Per-shipper serialisation of the capacity decision (Shipping:MaxActiveShipmentsPerShipper). The first statement of
    // the transaction takes an update lock on THAT one shipper row (and nothing else), so two requests that could fill the
    // same shipper queue up here, one after the other, instead of both counting 4 and both assigning (which would be
    // 6/5) or deadlocking on the range they both read. Other shippers are not affected. The lock lives in the database,
    // so it holds across several API instances.
    private async Task LockShipper(int shipperId, CancellationToken ct) =>
        await db.Database.SqlQuery<int>($"SELECT MaShipper AS Value FROM dbo.NguoiGiaoHang WITH (UPDLOCK, ROWLOCK) WHERE MaShipper = {shipperId}").ToListAsync(ct);

    private async Task<ShipmentResult> ExecuteOnce(ShipmentCommand c, CancellationToken ct)
    {
        var notices = new List<Notice>();
        int orderId;
        try
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            if (c.Action == ShipmentAction.Accept && c.Actor.Type == "SHIPPER")
                await LockShipper(c.Actor.Id, ct);
            else if (c.Action == ShipmentAction.Assign && c.ShipperId is int target)
                await LockShipper(target, ct);
            // The parcel row is read WITH an update lock (not a shared one that is later upgraded): two actors on the same
            // parcel then queue behind each other instead of both reading it and deadlocking on the upgrade to a write.
            var d = (await db.DonGiaoTanNoi.FromSqlInterpolated($"SELECT * FROM dbo.DonGiaoTanNoi WITH (UPDLOCK, ROWLOCK) WHERE MaVanDon = {c.MaVanDon}").ToListAsync(ct)).SingleOrDefault()
                ?? throw new ApiException(404, "Không tìm thấy vận đơn.", "SHIPMENT_NOT_FOUND");
            orderId = d.MaDonHang;
            if (c.EventId is Guid eventId && await db.LichSuVanChuyen.Where(x => x.MaSuKien == eventId).Select(x => (int?)x.MaDonHang).FirstOrDefaultAsync(ct) is int seenOn)
            {
                // The same event id for a DIFFERENT parcel is a client bug or an attack, not a replay.
                Guard.Require(seenOn == orderId, "Mã sự kiện này đã được dùng cho một vận đơn khác.", 409, "EVENT_ID_REUSED");
                return new ShipmentResult(await ShipmentViewBuilder.Build(db, orderId, ct), true);
            }
            Guard.Require(d.PhienBanQuyTrinh == 2, "Vận đơn thuộc quy trình cũ, không thể xử lý bằng luồng này.", 409, "LEGACY_SHIPMENT");
            var order = await db.DonHang.SingleAsync(x => x.MaDonHang == orderId, ct);
            var sellerId = await db.CuaHang.Where(s => s.MaCuaHang == order.MaCuaHang).Select(s => s.MaNguoiBan).SingleAsync(ct);
            var now = DateTime.UtcNow;

            var actorShipper = await Authorize(c, d, sellerId, ct);
            // Re-sending the final step of something already done is a harmless no-op, not an error.
            if (c.Action == ShipmentAction.ArriveReturn && d.TrangThaiVanChuyen == ShipmentStatus.Returning && d.ThoiGianHoanVe != null)
                return new ShipmentResult(await ShipmentViewBuilder.Build(db, orderId, ct), true);
            if (!ShipmentStateMachine.TryTransition(d.TrangThaiVanChuyen, c.Action, out var next))
                throw new ApiException(409, d.TrangThaiVanChuyen == ShipmentStatus.Assigned && c.Action == ShipmentAction.Accept
                    ? "Đơn này đã có shipper khác nhận."
                    : $"Vận đơn đang ở trạng thái {d.TrangThaiVanChuyen}, không thể thực hiện thao tác này.",
                    d.TrangThaiVanChuyen == ShipmentStatus.Assigned && c.Action == ShipmentAction.Accept ? "ALREADY_TAKEN" : "ILLEGAL_TRANSITION");

            var from = d.TrangThaiVanChuyen;
            long? attemptId = null;
            string? reasonCode = null;
            var note = Clean(c.Note);
            var actorLabel = c.Actor.Type;
            var orderActor = c.Actor.Type switch { "SELLER" => "SELLER", "ADMIN" => "STAFF", _ => "CARRIER" };
            var orderActorId = c.Actor.Type == "SHIPPER" ? c.Actor.Id : c.Actor.Id;
            string historyNote;

            switch (c.Action)
            {
                case ShipmentAction.Accept:
                case ShipmentAction.Assign:
                {
                    var target = c.Action == ShipmentAction.Accept ? actorShipper! : await TargetShipper(c, d, ct);
                    await RequireCapacity(target, d, ct);
                    d.MaShipper = target.MaShipper;
                    d.ThoiGianGanShipper = now;
                    historyNote = c.Action == ShipmentAction.Accept ? $"{target.HoTen} đã nhận đơn." : $"Đơn được giao cho {target.HoTen}.";
                    notices.Add(new Notice("SELLER", sellerId, NotificationEvents.ShipperNhanDon, new { maDonHang = orderId, tenShipper = target.HoTen }));
                    break;
                }
                case ShipmentAction.Pickup:
                    d.ThoiGianLayThucTe = now;
                    d.ThoiGianGiaoDuKien ??= now.AddHours(d.LoaiDichVu == "EXPRESS" ? 3 : 24);
                    historyNote = "Shipper đã lấy hàng tại cửa hàng.";
                    await orders.ChangeOrderWithinTransaction(orderId, new StatusRequest("SHIPPING", "Shipper đã lấy hàng"), orderActor, orderActorId, ct);
                    notices.Add(new Notice("BUYER", order.MaNguoiMua, NotificationEvents.DonDangGiao, new { maDonHang = orderId }));
                    break;
                case ShipmentAction.StartTransit:
                    historyNote = "Hàng đang được vận chuyển.";
                    break;
                case ShipmentAction.StartDelivery:
                {
                    if (from == ShipmentStatus.Rescheduled && d.ThoiGianHenGiaoLai is DateTime slot)
                        Guard.Require(DeliveryRules.MayStartRescheduled(now, slot), "Chưa đến thời gian hẹn giao lại.", 409, "TOO_EARLY");
                    Guard.Require(d.SoLanGiao < MaxAttempts, "Đã hết số lần giao tối đa.", 409, "MAX_ATTEMPTS");
                    var attempt = new LanGiaoHang { MaDonHang = orderId, SoLan = d.SoLanGiao + 1, MaShipper = d.MaShipper, BatDauLuc = now };
                    db.LanGiaoHang.Add(attempt);
                    d.SoLanGiao = attempt.SoLan;
                    d.ThoiGianBatDauGiao = now;
                    d.ThoiGianHenGiaoLai = null;
                    await db.SaveChangesAsync(ct);          // the attempt id is needed by the history row and by proof upload
                    attemptId = attempt.MaLanGiao;
                    historyNote = $"Bắt đầu giao hàng (lần {attempt.SoLan}).";
                    notices.Add(new Notice("BUYER", order.MaNguoiMua, NotificationEvents.DonSapGiao, new { maDonHang = orderId }));
                    break;
                }
                case ShipmentAction.CompleteDelivery:
                {
                    var attempt = await CurrentAttempt(orderId, ct);
                    attemptId = attempt.MaLanGiao;
                    var bypass = c.ProofBypass && c.Actor.Type == "SIMULATOR" && env.IsDevelopment() && configuration.GetValue<bool>("ShippingSimulation:AllowProofBypass");
                    if (!bypass)
                        Guard.Require(await db.BangChungGiaoHang.AnyAsync(x => x.MaLanGiao == attempt.MaLanGiao, ct),
                            "Cần chụp ảnh bằng chứng giao hàng trước khi hoàn tất.", 409, "PROOF_REQUIRED");
                    if (d.SoTienCOD > 0)
                    {
                        Guard.Require(c.CodConfirmed, $"Cần xác nhận đã thu đủ tiền mặt {d.SoTienCOD:N0}đ.", 409, "COD_NOT_CONFIRMED");
                        d.DaThuCOD = true;
                        d.SoTienDaThu = d.SoTienCOD;     // always the server's amount, never a figure from the client
                        d.ThoiGianThuCOD = now;
                    }
                    attempt.KetQua = "SUCCESS";
                    attempt.KetThucLuc = now;
                    d.ThoiGianGiaoThucTe = now;
                    historyNote = bypass ? "Giao hàng thành công (mô phỏng, bỏ qua ảnh bằng chứng)." : "Giao hàng thành công, đã có ảnh bằng chứng.";
                    await orders.ChangeOrderWithinTransaction(orderId, new StatusRequest("COMPLETED", "Giao hàng thành công"), orderActor, orderActorId, ct);
                    notices.Add(new Notice("BUYER", order.MaNguoiMua, NotificationEvents.DonGiaoThanhCong, new { maDonHang = orderId }));
                    notices.Add(new Notice("SELLER", sellerId, NotificationEvents.DonDaGiaoChoKhach, new { maDonHang = orderId }));
                    break;
                }
                case ShipmentAction.FailDelivery:
                {
                    Guard.Require(DeliveryRules.IsFailureReason(c.FailureReason), "Cần chọn lý do giao thất bại hợp lệ.", 400, "INVALID_REASON");
                    var attempt = await CurrentAttempt(orderId, ct);
                    attemptId = attempt.MaLanGiao;
                    reasonCode = c.FailureReason;
                    attempt.KetQua = "FAILED";
                    attempt.KetThucLuc = now;
                    attempt.MaLyDo = reasonCode;
                    attempt.GhiChuNoiBo = note;
                    d.LyDoGiaoThatBai = DeliveryRules.ReasonLabel(reasonCode);
                    historyNote = $"Giao không thành công: {DeliveryRules.ReasonLabel(reasonCode)}.";
                    notices.Add(new Notice("BUYER", order.MaNguoiMua, NotificationEvents.DonGiaoThatBai, new { maDonHang = orderId, lyDo = DeliveryRules.ReasonLabel(reasonCode) }));
                    break;
                }
                case ShipmentAction.Reschedule:
                {
                    Guard.Require(DeliveryRules.CanReschedule(d.SoLanGiao, MaxAttempts), "Đã hết số lần giao, chỉ có thể hoàn hàng.", 409, "MAX_ATTEMPTS");
                    Guard.Require(c.RescheduleAt is DateTime when && DeliveryRules.IsValidRescheduleTime(now, when.ToUniversalTime()),
                        "Cần chọn thời gian giao lại trong tương lai (tối đa 7 ngày).", 400, "INVALID_RESCHEDULE_TIME");
                    var at = c.RescheduleAt!.Value.ToUniversalTime();
                    var last = await db.LanGiaoHang.Where(x => x.MaDonHang == orderId).OrderByDescending(x => x.SoLan).FirstAsync(ct);
                    last.HenGiaoLaiLuc = at;
                    attemptId = last.MaLanGiao;
                    reasonCode = last.MaLyDo;
                    d.ThoiGianHenGiaoLai = at;
                    historyNote = $"Hẹn giao lại lúc {at.AddHours(7):HH:mm dd/MM/yyyy}.";
                    var data = new { maDonHang = orderId, lyDo = DeliveryRules.ReasonLabel(last.MaLyDo), hen = at.AddHours(7).ToString("HH:mm dd/MM/yyyy") };
                    notices.Add(new Notice("BUYER", order.MaNguoiMua, NotificationEvents.DonGiaoLai, data));
                    notices.Add(new Notice("SELLER", sellerId, NotificationEvents.DonGiaoLai, data));
                    break;
                }
                case ShipmentAction.StartReturn:
                {
                    var last = await db.LanGiaoHang.Where(x => x.MaDonHang == orderId).OrderByDescending(x => x.SoLan).FirstAsync(ct);
                    Guard.Require(DeliveryRules.CanStartReturn(d.SoLanGiao, MaxAttempts, last.MaLyDo),
                        "Chỉ được hoàn hàng khi đã hết số lần giao hoặc người nhận từ chối nhận hàng.", 409, "RETURN_NOT_ALLOWED");
                    attemptId = last.MaLanGiao;
                    reasonCode = last.MaLyDo;
                    d.ThoiGianBatDauHoan = now;
                    historyNote = "Bắt đầu hoàn hàng về cửa hàng.";
                    await orders.ChangeOrderWithinTransaction(orderId, new StatusRequest("RETURN_PENDING", d.LyDoGiaoThatBai), orderActor, orderActorId, ct);
                    var data = new { maDonHang = orderId, lyDo = DeliveryRules.ReasonLabel(last.MaLyDo) };
                    notices.Add(new Notice("BUYER", order.MaNguoiMua, NotificationEvents.DonDangHoan, data));
                    notices.Add(new Notice("SELLER", sellerId, NotificationEvents.DonDangHoan, data));
                    break;
                }
                case ShipmentAction.ArriveReturn:
                    d.ThoiGianHoanVe = now;
                    historyNote = "Hàng hoàn đã về tới cửa hàng, chờ người bán kiểm tra.";
                    notices.Add(new Notice("SELLER", sellerId, NotificationEvents.HangHoanDenShop, new { maDonHang = orderId }));
                    break;
                case ShipmentAction.CompleteReturn:
                    d.ThoiGianHoanVe ??= now;
                    d.ThoiGianXacNhanNhanHoan = now;
                    historyNote = "Người bán đã xác nhận nhận lại hàng hoàn.";
                    await orders.ChangeOrderWithinTransaction(orderId, new StatusRequest("RETURNED", "Người bán xác nhận đã nhận lại hàng hoàn"), orderActor, orderActorId, ct);
                    notices.Add(new Notice("BUYER", order.MaNguoiMua, NotificationEvents.DonDaHoanVe, new { maDonHang = orderId }));
                    break;
                default:
                    throw new ApiException(400, "Hành động vận chuyển không hợp lệ.", "UNKNOWN_ACTION");
            }

            d.TrangThaiVanChuyen = next;
            db.LichSuVanChuyen.Add(new LichSuVanChuyen
            {
                MaDonHang = orderId, TrangThai = next, TrangThaiCu = from, GhiChu = historyNote, ThoiGian = now,
                MaSuKien = c.EventId, LoaiNguoiThucHien = actorLabel, MaNguoiThucHien = c.Actor.Id == 0 ? null : c.Actor.Id,
                MaLanGiao = attemptId, MaLyDo = reasonCode,
            });
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ApiException(409, "Vận đơn vừa được cập nhật bởi người khác. Vui lòng tải lại.", "CONCURRENT_UPDATE");
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 } && c.EventId != null)
        {
            // The same event arrived twice at once and the other copy won: this one is a duplicate.
            db.ChangeTracker.Clear();
            var d2 = await db.DonGiaoTanNoi.AsNoTracking().SingleAsync(x => x.MaVanDon == c.MaVanDon, ct);
            return new ShipmentResult(await ShipmentViewBuilder.Build(db, d2.MaDonHang, ct), true);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            throw new ApiException(409, "Thao tác xung đột với một thao tác khác đang diễn ra. Vui lòng thử lại.", "CONCURRENT_UPDATE");
        }
        catch (SqlException ex) when (ex.Number == 3960)
        {
            throw new ApiException(409, "Vận đơn đang được xử lý bởi người khác. Vui lòng tải lại.", "CONCURRENT_UPDATE");
        }

        foreach (var n in notices)
            notifications.SendNotification(n.Role, n.UserId, n.Event, n.Data);
        return new ShipmentResult(await ShipmentViewBuilder.Build(db, orderId, ct), false);
    }

    // ---- authorisation -----------------------------------------------------------------------------------------
    // Returns the shipper entity when the actor is one (used by ACCEPT), otherwise null.
    private async Task<NguoiGiaoHang?> Authorize(ShipmentCommand c, DonGiaoTanNoi d, int sellerId, CancellationToken ct)
    {
        var a = c.Actor;
        switch (a.Type)
        {
            case "SHIPPER":
            {
                var s = await db.NguoiGiaoHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaShipper == a.Id, ct);
                Guard.Require(s is { TrangThaiTaiKhoan: "ACTIVE" }, "Tài khoản shipper không hoạt động.", 403, "SHIPPER_DISABLED");
                Guard.Require(s!.MaDVVC == d.MaDVVC, "Đơn này thuộc đơn vị vận chuyển khác.", 403, "FORBIDDEN");
                switch (c.Action)
                {
                    case ShipmentAction.Accept:
                        break;
                    case ShipmentAction.Assign:
                        Guard.Require(s.LaDieuPhoi, "Chỉ điều phối viên được phân công đơn.", 403, "FORBIDDEN");
                        break;
                    case ShipmentAction.CompleteReturn:
                        throw new ApiException(403, "Chỉ người bán xác nhận đã nhận hàng hoàn.", "FORBIDDEN");
                    default:
                        Guard.Require(d.MaShipper == a.Id, "Đơn này không được giao cho bạn.", 403, "NOT_ASSIGNED_SHIPPER");
                        break;
                }
                return s;
            }
            case "CARRIER":
            case "SIMULATOR":
            {
                Guard.Require(a.CarrierId != null && a.CarrierId == d.MaDVVC, "Đơn này thuộc đơn vị vận chuyển khác.", 403, "WRONG_CARRIER");
                Guard.Require(c.Action is not ShipmentAction.CompleteReturn and not ShipmentAction.Accept, "Hệ thống vận chuyển không thực hiện thao tác này.", 403, "FORBIDDEN");
                // A carrier system acts on behalf of the shipper it names; for steps after assignment it must be the assigned one.
                if (c.Action != ShipmentAction.Assign)
                    Guard.Require(c.ShipperId != null && c.ShipperId == d.MaShipper, "Hệ thống vận chuyển phải nêu đúng shipper đang phụ trách đơn.", 403, "NOT_ASSIGNED_SHIPPER");
                return null;
            }
            case "SELLER":
                Guard.Require(c.Action == ShipmentAction.CompleteReturn && a.Id == sellerId, "Bạn không có quyền với vận đơn này.", 403, "FORBIDDEN");
                return null;
            case "ADMIN":
                Guard.Require(c.Action is ShipmentAction.Assign or ShipmentAction.CompleteReturn, "Quản trị viên không thực hiện thao tác này.", 403, "FORBIDDEN");
                return null;
            default:
                throw new ApiException(403, "Không xác định được người thực hiện.", "FORBIDDEN");
        }
    }

    private async Task<NguoiGiaoHang> TargetShipper(ShipmentCommand c, DonGiaoTanNoi d, CancellationToken ct)
    {
        Guard.Require(c.ShipperId != null, "Cần chọn shipper.", 400, "SHIPPER_REQUIRED");
        var s = await db.NguoiGiaoHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaShipper == c.ShipperId, ct)
            ?? throw new ApiException(404, "Không tìm thấy shipper.", "SHIPPER_NOT_FOUND");
        Guard.Require(s.TrangThaiTaiKhoan == "ACTIVE" && s.MaDVVC == d.MaDVVC, "Shipper không hợp lệ cho đơn này.", 409, "SHIPPER_NOT_ELIGIBLE");
        return s;
    }

    // At most N shipments that are still on a shipper's hands. The count and the assignment share one transaction.
    private async Task RequireCapacity(NguoiGiaoHang s, DonGiaoTanNoi d, CancellationToken ct)
    {
        if (d.MaShipper == s.MaShipper)
            return;
        var active = await db.DonGiaoTanNoi.CountAsync(x => x.MaShipper == s.MaShipper && ActiveStatuses.Contains(x.TrangThaiVanChuyen), ct);
        Guard.Require(active < MaxActive, $"Shipper đang phụ trách tối đa {MaxActive} đơn, hãy hoàn tất bớt đơn trước khi nhận thêm.", 409, "CAPACITY_REACHED");
    }

    private async Task<LanGiaoHang> CurrentAttempt(int orderId, CancellationToken ct) =>
        await db.LanGiaoHang.SingleOrDefaultAsync(x => x.MaDonHang == orderId && x.KetQua == "IN_PROGRESS", ct)
        ?? throw new ApiException(409, "Không có lần giao nào đang diễn ra.", "NO_ACTIVE_ATTEMPT");

    private static string? Clean(string? s)
    {
        s = s?.Trim();
        return string.IsNullOrEmpty(s) ? null : s.Length > 500 ? s[..500] : s;
    }
}
