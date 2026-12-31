using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Implementations;

// Settings and the one lock primitive shared by every code path that changes a MoMo payment. Create's claim and save,
// the IPN, the buyer's cancel, the expiry sweeper and the recovery worker all take the payment row first (UPDLOCK),
// so they run one after another on a payment and each re-checks the state it finds.
public static class MomoInitiation
{
    // How long one Create owns the right to call MoMo. It must outlast the gateway HttpClient timeout (40 s, see
    // ServiceCollectionExtensions) plus the save, otherwise a slow-but-alive Create could lose its lease mid-call.
    // The only place this value is decided; tests shorten it with Payments:MomoInitiationLeaseSeconds.
    public static TimeSpan Lease(IConfiguration config) => TimeSpan.FromSeconds(Math.Max(2, config.GetValue<int?>("Payments:MomoInitiationLeaseSeconds") ?? 60));

    // How long a second Create (double click) waits for the first one's PayUrl before answering MOMO_INITIATING.
    public static TimeSpan Wait(IConfiguration config) => TimeSpan.FromSeconds(Math.Max(0, config.GetValue<int?>("Payments:MomoInitiationWaitSeconds") ?? 8));

    // Minimum gap between two MoMo queries about the same stalled payment.
    public static TimeSpan ReconcileInterval(IConfiguration config) => TimeSpan.FromSeconds(Math.Max(1, config.GetValue<int?>("Payments:MomoReconcileIntervalSeconds") ?? 120));

    // The MoMo payment of a checkout group, read with an update lock. The caller owns the (Serializable) transaction.
    public static async Task<GiaoDichThanhToan?> LockMomoPayment(this V2DbContext db, Guid groupId, CancellationToken ct) =>
        (await db.GiaoDichThanhToan.FromSqlInterpolated($"SELECT * FROM dbo.GiaoDichThanhToan WITH (UPDLOCK, ROWLOCK) WHERE MaNhomDonHang = {groupId} AND PhuongThuc = 'MOMO'").ToListAsync(ct)).SingleOrDefault();

    public static async Task<GiaoDichThanhToan?> LockOnlinePayment(this V2DbContext db, Guid groupId, CancellationToken ct) =>
        (await db.GiaoDichThanhToan.FromSqlInterpolated($"SELECT * FROM dbo.GiaoDichThanhToan WITH (UPDLOCK, ROWLOCK) WHERE MaNhomDonHang = {groupId} AND PhuongThuc IN ('MOMO', 'BANK_TRANSFER')").ToListAsync(ct)).SingleOrDefault();

    // The same, found by the identifiers MoMo echoes in the IPN.
    public static async Task<GiaoDichThanhToan?> LockMomoPayment(this V2DbContext db, string orderId, string requestId, CancellationToken ct) =>
        (await db.GiaoDichThanhToan.FromSqlInterpolated($"SELECT * FROM dbo.GiaoDichThanhToan WITH (UPDLOCK, ROWLOCK) WHERE PhuongThuc = 'MOMO' AND MaDonHangDoiTac = {orderId} AND MaYeuCau = {requestId}").ToListAsync(ct)).SingleOrDefault();
}
