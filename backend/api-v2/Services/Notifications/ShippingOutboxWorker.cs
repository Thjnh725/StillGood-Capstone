using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Integrations.Shipping;
namespace StillGood.Api.V2.Services.Notifications;

// Delivers the outbox rows written by the order/shipment transactions to the carrier: "a parcel is ready" and
// "a parcel was cancelled". No HTTP call ever happens inside a checkout or order transaction; if the carrier is
// down the row simply waits and is retried with growing delays. A row is claimed with a short lease, so two API
// instances (or a restart in the middle of a call) never send the same row at the same moment.
public sealed class ShippingOutboxWorker(IServiceScopeFactory scopes, ILogger<ShippingOutboxWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan Lease = TimeSpan.FromMinutes(2);
    private const int MaxAttempts = 8;

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        using var timer = new PeriodicTimer(Interval);
        do
        {
            try
            {
                await RunOnce(stop);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Shipping outbox pass failed.");
            }
        }
        while (await timer.WaitForNextTickAsync(stop));
    }

    private static TimeSpan Backoff(int attempt) => TimeSpan.FromSeconds(Math.Min(600, 10 * Math.Pow(2, attempt - 1)));

    public async Task RunOnce(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<V2DbContext>();
        var client = scope.ServiceProvider.GetRequiredService<IShippingCarrierClient>();
        var configuration = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        var now = DateTime.UtcNow;
        var due = await db.HopThuDiVanChuyen.AsNoTracking().Where(x => x.TrangThai == "PENDING" && x.LanThuTiepTheo <= now)
            .OrderBy(x => x.MaOutbox).Select(x => x.MaOutbox).Take(20).ToListAsync(ct);
        foreach (var id in due)
        {
            var claimed = await db.HopThuDiVanChuyen.Where(x => x.MaOutbox == id && x.TrangThai == "PENDING" && x.LanThuTiepTheo <= now)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.LanThuTiepTheo, now.Add(Lease)), ct);
            if (claimed != 1)
                continue;                  // another worker took it
            var row = await db.HopThuDiVanChuyen.SingleAsync(x => x.MaOutbox == id, ct);
            CarrierCallResult result;
            try
            {
                result = await Deliver(db, client, configuration, row, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Outbox item {Id} failed unexpectedly.", id);
                result = new CarrierCallResult(false, "Lỗi nội bộ khi gửi.");
            }
            row.SoLanThu++;
            if (result.Success)
            {
                row.TrangThai = "SENT";
                row.SentAt = DateTime.UtcNow;
                row.LoiCuoi = null;
            }
            else
            {
                row.LoiCuoi = result.Error is { Length: > 500 } e ? e[..500] : result.Error;
                if (row.SoLanThu >= MaxAttempts)
                    row.TrangThai = "FAILED";
                else
                    row.LanThuTiepTheo = DateTime.UtcNow + Backoff(row.SoLanThu);
            }
            await db.SaveChangesAsync(ct);
        }
    }

    private static async Task<CarrierCallResult> Deliver(V2DbContext db, IShippingCarrierClient client, IConfiguration configuration, HopThuDiVanChuyen row, CancellationToken ct)
    {
        var shipment = await db.DonGiaoTanNoi.AsNoTracking().Where(x => x.MaDonHang == row.MaDonHang)
            .Select(x => new { Delivery = x, Code = db.DonViVanChuyen.Where(c => c.MaDVVC == x.MaDVVC).Select(c => c.MaDonVi).FirstOrDefault() })
            .SingleOrDefaultAsync(ct);
        var d = shipment?.Delivery;
        if (d?.MaVanDon == null || d.MaDVVC == null)
            return new CarrierCallResult(false, "Vận đơn chưa có đơn vị vận chuyển.");
        var code = shipment!.Code ?? throw new InvalidOperationException("Carrier not found.");
        if (row.Loai == "CARRIER_CANCEL")
            return await client.CancelSigned(code, d.MaVanDon, ct);
        // A parcel that is already finished or cancelled (the carrier was down all along) needs no registration.
        if (Domain.Shipping.ShipmentStatus.IsTerminal(d.TrangThaiVanChuyen))
            return new CarrierCallResult(true);
        var info = await (from order in db.DonHang.AsNoTracking()
            join shop in db.CuaHang.AsNoTracking() on order.MaCuaHang equals shop.MaCuaHang
            where order.MaDonHang == row.MaDonHang
            select new
            {
                shop.TenCuaHang, shop.DiaChi, shop.Hotline, order.TenNguoiNhan, order.SDTNguoiNhan, order.DiaChiNhan,
                ItemCount = db.ChiTietDonHang.Count(x => x.MaDonHang == order.MaDonHang),
                FirstName = db.ChiTietDonHang.Where(x => x.MaDonHang == order.MaDonHang).OrderBy(x => x.MaChiTietDonHang).Select(x => x.TenSanPhamSnapshot).FirstOrDefault(),
                FirstQuantity = db.ChiTietDonHang.Where(x => x.MaDonHang == order.MaDonHang).OrderBy(x => x.MaChiTietDonHang).Select(x => (int?)x.SoLuong).FirstOrDefault()
            }).SingleAsync(ct);
        var description = info.ItemCount switch
        {
            0 => null,
            1 => $"{info.FirstName} (x{info.FirstQuantity})",
            _ => $"{info.FirstName} và {info.ItemCount - 1} sản phẩm khác",
        };
        var eventsUrl = configuration["Shipping:CarrierEventsUrl"] ?? "";
        return await client.RegisterSigned(code, new CarrierRegistration(d.MaVanDon, d.LoaiDichVu, info.TenCuaHang, info.DiaChi, info.Hotline,
            info.TenNguoiNhan, info.SDTNguoiNhan, info.DiaChiNhan, description, d.SoTienCOD, d.PhiVanChuyen, eventsUrl), ct);
    }
}
