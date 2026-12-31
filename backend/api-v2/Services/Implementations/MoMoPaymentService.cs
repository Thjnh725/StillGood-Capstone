using Microsoft.EntityFrameworkCore;
using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class MoMoPaymentService(IMomoGatewayClient gateway, V2DbContext db, IConfiguration config, INotificationService notifications, IVoucherService vouchers, IOrderService orderService, ILogger<MoMoPaymentService> logger) : IMoMoPaymentService
{
    private string Setting(string name) =>
        Environment.GetEnvironmentVariable($"MoMoV2__{name}")
        ?? Environment.GetEnvironmentVariable($"MOMO_{name.ToUpperInvariant()}")
        ?? config[$"MoMoV2:{name}"]
        ?? "";

    private bool IsEnabled()
    {
        var envVal = Environment.GetEnvironmentVariable("MoMoV2__Enabled")
                     ?? Environment.GetEnvironmentVariable("MOMO_ENABLED");
        if (!string.IsNullOrWhiteSpace(envVal))
        {
            return bool.TryParse(envVal, out var b) && b;
        }
        return config.GetValue<bool>("MoMoV2:Enabled");
    }

    private void Configured()
    {
        Guard.Require(IsEnabled() && new[] { "PartnerCode", "AccessKey", "SecretKey", "Endpoint", "RedirectUrl", "IpnUrl" }.All(x => !string.IsNullOrWhiteSpace(Setting(x))), "Configure MoMoV2 settings first.", 503);
        Guard.Require(Uri.TryCreate(Setting("Endpoint"), UriKind.Absolute, out var uri) && uri.Scheme == "https" && uri.Host is "test-payment.momo.vn" or "payment.momo.vn", "Use official HTTPS MoMo endpoint.", 503);
    }
    // MoMo Create in three short steps, with NO database transaction open while MoMo is being called:
    //   1. Claim  (Serializable): validate, then take a lease (KhoiTaoDen + a fresh KhoiTaoToken) with one conditional UPDATE.
    //   2. HTTP   : call MoMo with the payment's immutable orderId/requestId/amount.
    //   3. Save   (Serializable): reload the payment, and only if this Create still owns the lease (token) and the payment
    //             is still PENDING, store the PayUrl. Anything else (paid, cancelled, expired, a newer Create) wins as it is.
    // The payment row is the only arbiter: no in-memory lock decides anything, so it holds across API instances and restarts.
    public async Task<object> Create(Guid groupId, int buyerId, CancellationToken ct)
    {
        Configured();
        var claim = await DeadlockRetry.Run(() => Claim(groupId, buyerId, ct), () => db.ChangeTracker.Clear(), ct);
        if (claim.Ready != null)
            return claim.Ready;
        if (claim.Token == null)
            return await WaitForPayUrl(groupId, ct);

        MomoGatewayResult result;
        try
        {
            // Not tied to the caller's token: a buyer who closes the tab must not turn a payment MoMo already created
            // into an unknown outcome. HttpClient.Timeout (40 s) bounds the call.
            result = await gateway.CreatePayment(claim.Endpoint, claim.Payload!, CancellationToken.None);
        }
        catch (Exception ex)
        {
            logger.LogWarning("MoMo Create for group {Group} ended without an answer ({Error}); outcome unknown, lease left to expire.", groupId, ex.GetType().Name);
            throw UnknownOutcome(claim);
        }
        var (kind, resultCode, message) = ClassifyCreate(result, claim);
        if (kind == CreateKind.Unknown)
        {
            logger.LogWarning("MoMo Create for group {Group} answered HTTP {Http} / resultCode {Code}: outcome not confirmed, lease left to expire.", groupId, result.HttpStatus, resultCode);
            throw UnknownOutcome(claim);
        }
        try
        {
            return await DeadlockRetry.Run(() => Save(claim, kind, result.Body!.Value, resultCode, message), () => db.ChangeTracker.Clear(), CancellationToken.None);
        }
        catch (ApiException)
        {
            throw;
        }
        catch (Exception ex)
        {
            // MoMo answered but the answer could not be stored. Nothing was written, the lease is left to expire, and the buyer
            // presses pay again: the retry re-uses the same ids, so MoMo hands back the same payment.
            logger.LogError(ex, "MoMo Create for group {Group} succeeded at the gateway but saving the result failed; lease left to expire.", groupId);
            throw new ApiException(503, "Chưa lưu được liên kết thanh toán MoMo. Vui lòng thử lại sau ít phút.", "MOMO_FINALIZE_FAILED")
            {
                RetryAfterSeconds = (int)Math.Clamp(Math.Ceiling((claim.LeaseEnd - DateTime.UtcNow).TotalSeconds), 1, 600)
            };
        }
    }

    private enum CreateKind { Success, Rejected, Unknown }

    private sealed record CreateClaim(object? Ready, Guid? Token, Guid GroupId, string Endpoint, object? Payload, string OrderId, string RequestId, long Amount, DateTime LeaseEnd);

    private async Task<CreateClaim> Claim(Guid groupId, int buyerId, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        // The payment row is locked first (see MomoInitiation); only then the group and orders.
        var payment = await db.LockMomoPayment(groupId, ct);
        var group = await db.NhomDonHang.SingleOrDefaultAsync(x => x.MaNhomDonHang == groupId && x.MaNguoiMua == buyerId, ct) ?? throw new ApiException(404, "Group not found.");
        Guard.Require(group.TrangThaiThanhToan is "UNPAID" or "PENDING", "Group already settled.", 409);
        if (payment == null)
            throw new ApiException(409, "Checkout must select MOMO.");
        Guard.Require(payment.TrangThai == "PENDING", "Transaction not pending.", 409);
        var orders = await db.DonHang.Where(x => x.MaNhomDonHang == groupId).ToListAsync(ct);
        Guard.Require(orders.All(x => x.TrangThaiDonHang == "PENDING_PAYMENT"), "Order group changed/cancelled.", 409);
        var now = DateTime.UtcNow;
        var expired = await (from detail in db.ChiTietDonHang join lot in db.LoSanPham on detail.MaLo equals lot.MaLo where orders.Select(x => x.MaDonHang).Contains(detail.MaDonHang) && lot.HanSuDung <= now select lot.MaLo).AnyAsync(ct);
        Guard.Require(!expired, "Order contains expired lots.", 409);
        if (payment.PayUrl != null)
            return new CreateClaim(Result(payment), null, groupId, "", null, "", "", 0, now);
        // Another Create owns a live lease: do not call MoMo a second time.
        if (payment.KhoiTaoDen > now)
            return new CreateClaim(null, null, groupId, "", null, "", "", 0, now);

        var lease = MomoInitiation.Lease(config);
        var token = Guid.NewGuid();
        var leaseEnd = now + lease;
        var id = payment.MaGiaoDich;
        var claimed = await db.GiaoDichThanhToan
            .Where(x => x.MaGiaoDich == id && x.TrangThai == "PENDING" && x.PayUrl == null && (x.KhoiTaoDen == null || x.KhoiTaoDen <= now))
            .ExecuteUpdateAsync(u => u.SetProperty(x => x.KhoiTaoDen, leaseEnd).SetProperty(x => x.KhoiTaoToken, token).SetProperty(x => x.SoLanKhoiTao, x => x.SoLanKhoiTao + 1), ct);
        if (claimed != 1)
            return new CreateClaim(null, null, groupId, "", null, "", "", 0, now);

        var partner = Setting("PartnerCode");
        var amount = (long)payment.SoTien;
        var orderInfo = $"StillGood {groupId}";
        var raw = $"accessKey={Setting("AccessKey")}&amount={amount.ToString(CultureInfo.InvariantCulture)}&extraData=&ipnUrl={Setting("IpnUrl")}&orderId={payment.MaDonHangDoiTac}&orderInfo={orderInfo}&partnerCode={partner}&redirectUrl={Setting("RedirectUrl")}&requestId={payment.MaYeuCau}&requestType=captureWallet";
        // Reuse the immutable orderId/requestId/amount on every attempt (provider idempotency); nothing here is regenerated.
        var payload = new
        {
            partnerCode = partner,
            requestId = payment.MaYeuCau,
            amount,
            orderId = payment.MaDonHangDoiTac,
            orderInfo,
            redirectUrl = Setting("RedirectUrl"),
            ipnUrl = Setting("IpnUrl"),
            requestType = "captureWallet",
            extraData = "",
            autoCapture = true,
            lang = "vi",
            signature = MomoSignatures.Hash(Setting("SecretKey"), raw)
        };
        await tx.CommitAsync(ct);
        return new CreateClaim(null, token, groupId, Setting("Endpoint"), payload, payment.MaDonHangDoiTac, payment.MaYeuCau, amount, leaseEnd);
    }

    // Decides what MoMo's answer means. Success needs a 2xx answer whose orderId, requestId and amount are exactly ours and a
    // payUrl. A definite refusal is any other answer that carries a final resultCode. Everything else (no answer, 5xx, an
    // unparsable body, "still processing"/duplicate codes, an answer for different ids) leaves the outcome unknown.
    private static (CreateKind Kind, int? ResultCode, string? Message) ClassifyCreate(MomoGatewayResult r, CreateClaim c)
    {
        if (r.Body is not JsonElement body || body.ValueKind != JsonValueKind.Object || !body.TryGetProperty("resultCode", out var rcElement) || !rcElement.TryGetInt32(out var rc))
            return (CreateKind.Unknown, null, null);
        var message = body.TryGetProperty("message", out var m) && m.ValueKind == JsonValueKind.String ? m.GetString() : null;
        if (rc == 0)
        {
            var matches = r.HttpStatus is >= 200 and < 300
                && Text(body, "orderId") == c.OrderId && Text(body, "requestId") == c.RequestId
                && body.TryGetProperty("amount", out var a) && a.ValueKind == JsonValueKind.Number && a.TryGetInt64(out var amount) && amount == c.Amount
                && !string.IsNullOrWhiteSpace(Text(body, "payUrl"));
            return (matches ? CreateKind.Success : CreateKind.Unknown, rc, message);
        }
        if (r.HttpStatus >= 500 || rc is 1000 or 7000 or 7002 or 9000 or 40 or 41)
            return (CreateKind.Unknown, rc, message);
        return (CreateKind.Rejected, rc, message);
    }

    private static string? Text(JsonElement body, string name) => body.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static string? ExtractFingerprint(string? rawResponse)
    {
        if (string.IsNullOrWhiteSpace(rawResponse)) return null;
        try
        {
            using var doc = JsonDocument.Parse(rawResponse);
            if (doc.RootElement.TryGetProperty("idempotencyFingerprint", out var prop))
                return prop.GetString();
        }
        catch { }
        return null;
    }

    private static object Result(GiaoDichThanhToan p) => new { p.MaGiaoDich, p.PayUrl, p.Deeplink, p.QrCodeUrl };

    private ApiException UnknownOutcome(CreateClaim c) => new(502, "Chưa xác nhận được kết quả tạo thanh toán MoMo. Vui lòng thử lại sau ít phút.", "MOMO_OUTCOME_UNKNOWN")
    {
        RetryAfterSeconds = (int)Math.Clamp(Math.Ceiling((c.LeaseEnd - DateTime.UtcNow).TotalSeconds), 1, 600)
    };

    private async Task<object> Save(CreateClaim c, CreateKind kind, JsonElement body, int? resultCode, string? message)
    {
        db.ChangeTracker.Clear();
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, CancellationToken.None);
        var payment = await db.LockMomoPayment(c.GroupId, CancellationToken.None) ?? throw new ApiException(404, "Transaction not found.");
        // Reload decides. A different token means a newer Create owns the payment; a state other than PENDING means the IPN, the
        // buyer or the expiry sweeper already settled it. Either way this response is stale: write NOTHING (not even RawResponse),
        // so it can never overwrite what another path stored.
        if (payment.KhoiTaoToken != c.Token || payment.TrangThai != "PENDING")
            return Superseded(payment);
        var group = await db.NhomDonHang.SingleAsync(x => x.MaNhomDonHang == c.GroupId, CancellationToken.None);
        var orders = await db.DonHang.Where(x => x.MaNhomDonHang == c.GroupId).ToListAsync(CancellationToken.None);
        payment.KhoiTaoDen = null;
        payment.KhoiTaoToken = null;
        if (kind == CreateKind.Success)
        {
            payment.PayUrl = Text(body, "payUrl");
            payment.Deeplink = Text(body, "deeplink");
            payment.QrCodeUrl = Text(body, "qrCodeUrl");
            var existingFingerprint = ExtractFingerprint(payment.RawResponse);
            payment.RawResponse = JsonSerializer.Serialize(new
            {
                idempotencyFingerprint = existingFingerprint,
                gatewayResponse = body
            });
            group.TrangThaiThanhToan = "PENDING";
            foreach (var order in orders.Where(x => x.TrangThaiDonHang == "PENDING_PAYMENT"))
                order.TrangThaiThanhToan = "PENDING";
            await db.SaveChangesAsync(CancellationToken.None);
            await tx.CommitAsync(CancellationToken.None);
            return Result(payment);
        }
        // Definite refusal: free the lease so the buyer can try again at once (the payment stays PENDING, as before).
        payment.MaKetQua = resultCode;
        payment.ThongDiep = message == null ? null : message[..Math.Min(500, message.Length)];
        await db.SaveChangesAsync(CancellationToken.None);
        await tx.CommitAsync(CancellationToken.None);
        throw new ApiException(502, "MoMo rejected payment creation.", "MOMO_REJECTED");
    }

    // What a Create that lost the payment must answer, from the state it just reloaded.
    private static object Superseded(GiaoDichThanhToan p)
    {
        if (p.TrangThai == "PAID")
            throw new ApiException(409, "Group already settled.");
        if (p.TrangThai != "PENDING")
            throw new ApiException(409, "Transaction not pending.");
        if (p.PayUrl != null)
            return Result(p);
        throw Initiating(p.KhoiTaoDen);
    }

    private static ApiException Initiating(DateTime? leaseEnd) => new(409, "Đang tạo liên kết thanh toán MoMo. Vui lòng thử lại sau giây lát.", "MOMO_INITIATING")
    {
        RetryAfterSeconds = (int)Math.Clamp(Math.Ceiling(((leaseEnd ?? DateTime.UtcNow) - DateTime.UtcNow).TotalSeconds), 1, 5)
    };

    // A second Create arrived while the first holds the lease. It never calls MoMo: it waits briefly (plain reads, no
    // transaction) for the first one's PayUrl, and answers MOMO_INITIATING if there is none yet.
    private async Task<object> WaitForPayUrl(Guid groupId, CancellationToken ct)
    {
        var until = DateTime.UtcNow + MomoInitiation.Wait(config);
        DateTime? leaseEnd;
        while (true)
        {
            var p = await db.GiaoDichThanhToan.AsNoTracking().Where(x => x.MaNhomDonHang == groupId && x.PhuongThuc == "MOMO").SingleAsync(ct);
            if (p.TrangThai != "PENDING" || p.PayUrl != null)
                return Superseded(p);
            leaseEnd = p.KhoiTaoDen;
            if (leaseEnd == null || leaseEnd <= DateTime.UtcNow || DateTime.UtcNow >= until)
                break;
            await Task.Delay(250, ct);
        }
        throw Initiating(leaseEnd);
    }

    // Recovery, SAFE MODE: for payments whose Create lease ran out without a PayUrl, ask MoMo what it knows and record
    // when we asked. It never marks anything paid (only a verified IPN does), never calls Create again and never touches
    // orders, vouchers, stock or money: what MoMo says is logged for whoever reconciles. Returns how many payments were queried.
    public async Task<int> ReconcileStaleInitiations(DateTime now, CancellationToken ct)
    {
        if (!IsEnabled())
            return 0;
        Configured();
        var cutoff = now - MomoInitiation.ReconcileInterval(config);
        var candidates = await db.GiaoDichThanhToan.AsNoTracking()
            .Where(x => x.PhuongThuc == "MOMO" && x.TrangThai == "PENDING" && x.PayUrl == null && x.KhoiTaoDen != null && x.KhoiTaoDen <= now
                        && (x.ThoiGianHetHan == null || x.ThoiGianHetHan > now) && (x.LanDoiSoatCuoi == null || x.LanDoiSoatCuoi < cutoff))
            .OrderBy(x => x.KhoiTaoDen).Take(20).Select(x => new { x.MaGiaoDich, x.MaNhomDonHang, x.MaDonHangDoiTac, x.SoTien }).ToListAsync(ct);
        var queried = 0;
        foreach (var c in candidates)
        {
            // Claim the row for this pass: whoever moves LanDoiSoatCuoi first asks MoMo; the same conditional UPDATE keeps two
            // API instances from querying the same payment, and it does not touch the Create lease.
            var id = c.MaGiaoDich;
            var claimed = await db.GiaoDichThanhToan
                .Where(x => x.MaGiaoDich == id && x.TrangThai == "PENDING" && x.PayUrl == null && x.KhoiTaoDen != null && x.KhoiTaoDen <= now && (x.LanDoiSoatCuoi == null || x.LanDoiSoatCuoi < cutoff))
                .ExecuteUpdateAsync(u => u.SetProperty(x => x.LanDoiSoatCuoi, now), ct);
            if (claimed != 1)
                continue;
            queried++;
            string outcome;
            try
            {
                // A query is its own request: it gets its own requestId, never the payment's (that one belongs to Create).
                var requestId = Guid.NewGuid().ToString();
                var raw = $"accessKey={Setting("AccessKey")}&orderId={c.MaDonHangDoiTac}&partnerCode={Setting("PartnerCode")}&requestId={requestId}";
                var payload = new { partnerCode = Setting("PartnerCode"), requestId, orderId = c.MaDonHangDoiTac, lang = "vi", signature = MomoSignatures.Hash(Setting("SecretKey"), raw) };
                var result = await gateway.QueryPayment(QueryEndpoint(), payload, ct);
                outcome = DescribeQuery(result, c.SoTien);
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                outcome = $"UNKNOWN (no answer: {ex.GetType().Name})";
            }
            if (outcome.StartsWith("SUCCESS", StringComparison.Ordinal))
                logger.LogWarning("MoMo reconciliation: group {Group} order {Order} is reported PAID by MoMo but no verified IPN has arrived and the Create result was never saved. Nothing was changed; waiting for the IPN or manual reconciliation. Query: {Outcome}", c.MaNhomDonHang, c.MaDonHangDoiTac, outcome);
            else
                logger.LogInformation("MoMo reconciliation: group {Group} order {Order} query: {Outcome}. Nothing was changed.", c.MaNhomDonHang, c.MaDonHangDoiTac, outcome);
        }
        return queried;
    }

    private string QueryEndpoint()
    {
        var configured = Setting("QueryEndpoint");
        var endpoint = !string.IsNullOrWhiteSpace(configured) ? configured : Regex.Replace(Setting("Endpoint"), "/create/?$", "/query");
        Guard.Require(Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) && uri.Scheme == "https" && uri.Host is "test-payment.momo.vn" or "payment.momo.vn", "Use official HTTPS MoMo endpoint.", 503);
        return endpoint;
    }

    // Informational only: the query contract (authenticity, fields) is not verified, so nothing here changes state.
    private static string DescribeQuery(MomoGatewayResult r, decimal expectedAmount)
    {
        if (r.Body is not JsonElement body || body.ValueKind != JsonValueKind.Object || !body.TryGetProperty("resultCode", out var rcElement) || !rcElement.TryGetInt32(out var rc))
            return $"UNKNOWN (HTTP {r.HttpStatus}, no resultCode)";
        var amountNote = body.TryGetProperty("amount", out var a) && a.TryGetInt64(out var amount) ? (amount == (long)expectedAmount ? "amount matches" : "AMOUNT DIFFERS") : "no amount";
        return rc switch
        {
            0 => $"SUCCESS (resultCode 0, {amountNote})",
            1000 or 7000 or 7002 or 9000 => $"PROCESSING (resultCode {rc})",
            _ => $"NOT_PAID_OR_UNKNOWN (resultCode {rc})"
        };
    }
    public async Task Notify(MomoIpn r, CancellationToken ct)
    {
        Configured();
        Guard.Require(r.PartnerCode == Setting("PartnerCode") && MomoSignatures.Verify(Setting("SecretKey"), MomoSignatures.NotificationRaw(Setting("AccessKey"), r), r.Signature), "Invalid payment signature.", 401);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        // Same lock as Create/cancel/sweeper: the payment row first. The IPN does not need a PayUrl, so it can win a race with Create.
        var payment = await db.LockMomoPayment(r.OrderId, r.RequestId, ct) ?? throw new ApiException(404, "Transaction not found.");
        Guard.Require(payment.SoTien == r.Amount, "Payment amount mismatch.", 409);
        if (payment.TrangThai == "PAID")
        {
            Guard.Require(payment.MaGiaoDichDoiTac == r.TransId.ToString(CultureInfo.InvariantCulture), "Transaction ID mismatch.", 409);
            return;
        }
        payment.MaKetQua = r.ResultCode;
        payment.RawCallback = JsonSerializer.Serialize(r);
        payment.ThongDiep = r.Message[..Math.Min(500, r.Message.Length)];
        if (r.ResultCode != 0)
        {
            // 1000/7000/7002 mean "still being processed", not "failed": leave the checkout waiting for the
            // final callback. Any other code is final, so the unpaid orders are cancelled and the stock, pickup
            // slot and voucher slot they held go back.
            var cancelled = r.ResultCode is 1000 or 7000 or 7002
                ? []
                : await orderService.CancelUnpaidGroup(payment.MaNhomDonHang, $"Thanh toán MoMo thất bại (mã {r.ResultCode}).", "FAILED", ct);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            await orderService.NotifyUnpaidCancelled(cancelled, "Thanh toán MoMo thất bại.", ct);
            return;
        }
        var group = await db.NhomDonHang.SingleAsync(x => x.MaNhomDonHang == payment.MaNhomDonHang, ct);
        var groupOrders = await db.DonHang.Where(x => x.MaNhomDonHang == payment.MaNhomDonHang).ToListAsync(ct);
        var newlyPayable = new List<DonHang>();
        var mustRefund = groupOrders.Any(x => x.TrangThaiDonHang == "CANCELLED") || await (from d in db.ChiTietDonHang
                                                                                      join lot in db.LoSanPham on d.MaLo equals lot.MaLo
                                                                                      where db.DonHang.Any(o => o.MaDonHang == d.MaDonHang && o.MaNhomDonHang == payment.MaNhomDonHang) && lot.HanSuDung <= DateTime.UtcNow
                                                                                      select lot.MaLo).AnyAsync(ct);
        payment.TrangThai = "PAID";
        payment.KhoiTaoDen = null;
        payment.KhoiTaoToken = null;
        payment.MaGiaoDichDoiTac = r.TransId.ToString(CultureInfo.InvariantCulture);
        payment.ThoiGianThanhToan = DateTime.UtcNow;
        group.TrangThaiThanhToan = "PAID";
        var refundOrderIds = groupOrders.Where(x => mustRefund && x.TrangThaiDonHang == "PENDING_PAYMENT").Select(x => x.MaDonHang).ToArray();
        var refundDetails = refundOrderIds.Length == 0 ? [] : await db.ChiTietDonHang
            .Where(x => refundOrderIds.Contains(x.MaDonHang)).OrderBy(x => x.MaLo).ToListAsync(ct);
        var refundDetailsByOrder = refundDetails.ToLookup(x => x.MaDonHang);
        var refundLots = await InventoryBatch.LoadTrackedLots(db, refundDetails.Select(x => x.MaLo), ct);
        foreach (var order in groupOrders)
        {
            order.TrangThaiThanhToan = "PAID";
            if (mustRefund && order.TrangThaiDonHang == "PENDING_PAYMENT")
            {
                foreach (var detail in refundDetailsByOrder[order.MaDonHang])
                {
                    var lot = refundLots[detail.MaLo];
                    Guard.Require(lot.SoLuongDaGiu >= detail.SoLuong, "Reservation mismatch.", 409);
                    lot.SoLuongDaGiu -= detail.SoLuong;
                    lot.SoLuongTon += detail.SoLuong;
                    if (lot.TrangThai == "SOLD_OUT")
                        lot.TrangThai = lot.HanSuDung > DateTime.UtcNow ? "ACTIVE" : "EXPIRED";
                }
                order.TrangThaiDonHang = "CANCELLED";
                await vouchers.ReleaseOrder(order.MaDonHang, ct);
                if (order.LoaiNhanHang == "DELIVERY")
                    await ShipmentOps.CancelForOrder(db, order.MaDonHang, "LATE_PAYMENT", DateTime.UtcNow, ct);
                db.LichSuDonHang.Add(new LichSuDonHang { MaDonHang = order.MaDonHang, TrangThaiCu = "PENDING_PAYMENT", TrangThaiMoi = "CANCELLED", NguoiThucHienLoai = "SYSTEM", GhiChu = "Late MoMo payment; refund reconciliation required" });
                continue;
            }
            if (order.TrangThaiDonHang == "PENDING_PAYMENT")
            {
                newlyPayable.Add(order);
                order.TrangThaiDonHang = "PENDING_CONFIRMATION";
                db.LichSuDonHang.Add(new LichSuDonHang { MaDonHang = order.MaDonHang, TrangThaiCu = "PENDING_PAYMENT", TrangThaiMoi = "PENDING_CONFIRMATION", NguoiThucHienLoai = "SYSTEM", GhiChu = "Verified MoMo IPN" });
            }
        }
        // A paid callback after cancellation requires compensation, never resurrection.
        if (mustRefund)
            db.HoanTien.Add(new HoanTien { MaGiaoDich = payment.MaGiaoDich, MaYeuCauHoan = Guid.NewGuid().ToString(), LyDo = "Payment received after cancellation/expiry; manual reconciliation required.", SoTienHoan = payment.SoTien, TrangThai = "PENDING" });
        await db.SaveChangesAsync(ct);
        // The gateway confirmed the money, so the voucher use is final. (When the payment is being refunded
        // because the order was already cancelled, the slot was released at cancellation and stays released.)
        if (!mustRefund)
            await vouchers.CommitGroup(payment.MaNhomDonHang, ct);
        await tx.CommitAsync(ct);
        var payableIds = newlyPayable.Select(x => x.MaDonHang).ToArray();
        var notificationRows = payableIds.Length == 0 ? [] : await (from order in db.DonHang.AsNoTracking()
            join store in db.CuaHang on order.MaCuaHang equals store.MaCuaHang
            where payableIds.Contains(order.MaDonHang)
            select new { order.MaDonHang, store.MaNguoiBan, Quantity = db.ChiTietDonHang.Where(d => d.MaDonHang == order.MaDonHang).Sum(d => d.SoLuong) })
            .ToDictionaryAsync(x => x.MaDonHang, ct);
        foreach (var order in newlyPayable)
        {
            var info = notificationRows[order.MaDonHang];
            notifications.SendNotification(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.DonHangMoi, new
            {
                maDonHang = order.MaDonHang,
                tenNguoiNhan = order.TenNguoiNhan,
                soMatHang = info.Quantity,
                tongTien = order.TongTien,
            });
        }
    }
}

