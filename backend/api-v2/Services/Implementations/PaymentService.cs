using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class PaymentService(V2DbContext db, IOrderService orders) : IPaymentService
{
    public async Task<object> Get(RequestActor actor, Guid id, CancellationToken ct)
    {
        var user = actor.Id;
        var group = await db.NhomDonHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaNhomDonHang == id && (actor.IsInRole("Staff") || actor.IsInRole("Admin") || actor.IsInRole("Buyer") && x.MaNguoiMua == user), ct) ?? throw new ApiException(404, "Payment group not found.");
        return new
        {
            group,
            transactions = await db.GiaoDichThanhToan.Where(x => x.MaNhomDonHang == id).Select(x => new { x.MaGiaoDich, x.PhuongThuc, x.SoTien, x.TrangThai, x.PayUrl, x.ThoiGianTao, x.ThoiGianThanhToan }).ToListAsync(ct)
        };
    }

    public async Task<object> MockSimulate(RequestActor actor, MockSimulateRequest r, CancellationToken ct)
    {
        var action = r.Action?.ToUpperInvariant();
        if (action is not ("DEMO_SUCCESS" or "DEMO_FAILED" or "DEMO_CANCELLED" or "DEMO_TIMEOUT"))
            throw new ApiException(400, "Sử dụng DEMO_SUCCESS, DEMO_FAILED, DEMO_CANCELLED hoặc DEMO_TIMEOUT.");

        var group = await db.NhomDonHang.SingleOrDefaultAsync(x => x.MaNhomDonHang == r.MaNhomDonHang, ct)
            ?? throw new ApiException(404, "Không tìm thấy nhóm đơn hàng.");

        if (!actor.IsInRole("Admin") && group.MaNguoiMua != actor.Id)
            throw new ApiException(403, "Bạn không có quyền thao tác trên đơn hàng của người khác.");

        if (action == "DEMO_SUCCESS")
        {
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
            var payment = await db.GiaoDichThanhToan.SingleOrDefaultAsync(x => x.MaNhomDonHang == r.MaNhomDonHang, ct);
            if (payment == null)
            {
                payment = new GiaoDichThanhToan
                {
                    MaNhomDonHang = r.MaNhomDonHang,
                    PhuongThuc = "MOMO",
                    SoTien = group.TongThanhToan,
                    TrangThai = "PAID",
                    MaDonHangDoiTac = group.MaNhomDonHang.ToString(),
                    MaYeuCau = Guid.NewGuid().ToString(),
                    MaGiaoDichDoiTac = "DEMO-TX-" + Guid.NewGuid().ToString("N")[..8],
                    ThoiGianTao = DateTime.UtcNow,
                    ThoiGianThanhToan = DateTime.UtcNow,
                    ThongDiep = "DEMO PAYMENT SIMULATED SUCCESSFULLY"
                };
                db.GiaoDichThanhToan.Add(payment);
            }
            else
            {
                payment.TrangThai = "PAID";
                payment.KhoiTaoDen = null;
                payment.KhoiTaoToken = null;
                payment.MaGiaoDichDoiTac = "DEMO-TX-" + Guid.NewGuid().ToString("N")[..8];
                payment.ThoiGianThanhToan = DateTime.UtcNow;
                payment.ThongDiep = "DEMO PAYMENT SIMULATED SUCCESSFULLY";
            }

            group.TrangThaiThanhToan = "PAID";
            var orderList = await db.DonHang.Where(x => x.MaNhomDonHang == r.MaNhomDonHang).ToListAsync(ct);
            foreach (var o in orderList)
            {
                o.TrangThaiThanhToan = "PAID";
                if (o.TrangThaiDonHang == "PENDING_PAYMENT")
                {
                    o.TrangThaiDonHang = "CONFIRMED";
                    db.LichSuDonHang.Add(new LichSuDonHang
                    {
                        MaDonHang = o.MaDonHang,
                        TrangThaiCu = "PENDING_PAYMENT",
                        TrangThaiMoi = "CONFIRMED",
                        NguoiThucHienLoai = "SYSTEM",
                        GhiChu = "Demo payment simulation (DEMO_SUCCESS)"
                    });
                }
            }
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return new { status = "PAID", message = "Thanh toán mô phỏng thành công (DEMO_SUCCESS)." };
        }
        else
        {
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
            var paymentStatus = action switch
            {
                "DEMO_CANCELLED" => "CANCELLED",
                "DEMO_TIMEOUT" => "EXPIRED",
                _ => "FAILED"
            };
            var cancelled = await orders.CancelUnpaidGroup(r.MaNhomDonHang, $"Thanh toán mô phỏng kết thúc: {action}", paymentStatus, ct, "BUYER", actor.Id);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            await orders.NotifyUnpaidCancelled(cancelled, $"Thanh toán mô phỏng kết thúc: {action}.", ct);
            return new { status = paymentStatus, message = $"Đã hủy giao dịch mô phỏng ({action}) và hoàn trả tồn kho." };
        }
    }
}

