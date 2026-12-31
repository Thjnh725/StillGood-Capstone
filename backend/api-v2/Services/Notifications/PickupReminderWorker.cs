using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Notifications;

// Sends one reminder per store-pickup order roughly two hours before the buyer's slot.
// Already-sent reminders are found in dbo.ThongBao, so restarts and overlapping passes
// never duplicate a reminder.
public sealed class PickupReminderWorker(IServiceScopeFactory scopes, ILogger<PickupReminderWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan Lead = TimeSpan.FromHours(2);

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        using var timer = new PeriodicTimer(Interval);
        do
        {
            try
            {
                await RunOnce(DateTime.UtcNow, stop);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Pickup reminder pass failed.");
            }
        }
        while (await timer.WaitForNextTickAsync(stop));
    }

    private async Task RunOnce(DateTime now, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<V2DbContext>();
        var notifications = scope.ServiceProvider.GetRequiredService<INotificationService>();
        var horizon = now + Lead;
        var due = await (from o in db.DonHang.AsNoTracking()
                         join p in db.DonTuDenCuaHang.AsNoTracking() on o.MaDonHang equals p.MaDonHang
                         where o.TrangThaiDonHang == "READY_FOR_PICKUP" && o.LoaiNhanHang == "STORE_PICKUP"
                             && p.ThoiGianNhanDuKien > now && p.ThoiGianNhanDuKien <= horizon
                             && !db.ThongBao.Any(t => t.VaiTroNhan == NotificationRouting.Buyer
                                 && t.Loai == NotificationEvents.NhacNhanHang && t.DuLieu != null
                                 && t.DuLieu.Contains("\"maDonHang\":" + o.MaDonHang.ToString() + ","))
                         select new { o.MaDonHang, o.MaNguoiMua, p.ThoiGianNhanDuKien })
            .ToListAsync(ct);
        foreach (var order in due)
        {
            // Stored in UTC; shown in Vietnam time (UTC+7) for the buyer.
            var gioNhan = order.ThoiGianNhanDuKien.AddHours(7).ToString("HH:mm");
            notifications.SendNotification(NotificationRouting.Buyer, order.MaNguoiMua, NotificationEvents.NhacNhanHang, new { maDonHang = order.MaDonHang, gioNhan });
        }
    }
}
