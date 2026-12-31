using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StillGood.Api.V2.Hubs;
namespace StillGood.Api.V2.Services.Notifications;

public sealed class NotificationWorker(NotificationQueue queue, IServiceScopeFactory scopes, IHubContext<NotificationHub> hub, IPushSender push, ILogger<NotificationWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        await foreach (var job in queue.Reader.ReadAllAsync(stop))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<V2DbContext>();
                var row = new ThongBao
                {
                    VaiTroNhan = job.VaiTro,
                    MaNguoiNhan = job.MaNguoiNhan,
                    Loai = job.Loai,
                    TieuDe = job.TieuDe,
                    NoiDung = job.NoiDung,
                    DuLieu = job.DuLieu,
                    ThoiGianTao = DateTime.UtcNow,
                };
                if (job.PersistedId is long persistedId)
                {
                    row = await db.ThongBao.AsNoTracking().SingleAsync(x => x.MaThongBao == persistedId, stop);
                }
                else
                {
                    db.ThongBao.Add(row);
                    await db.SaveChangesAsync(stop);
                }

                var payload = new
                {
                    maThongBao = row.MaThongBao,
                    loai = row.Loai,
                    tieuDe = row.TieuDe,
                    noiDung = row.NoiDung,
                    duLieu = System.Text.Json.Nodes.JsonNode.Parse(row.DuLieu ?? "{}"),
                    amThanh = job.AmThanh,
                    thoiGianTao = row.ThoiGianTao,
                };
                await hub.Clients.Group(NotificationRouting.Group(job.VaiTro, job.MaNguoiNhan)).SendAsync("NhanThongBao", payload, stop);
                await push.SendAsync(job.VaiTro, job.MaNguoiNhan, row.TieuDe, row.NoiDung, stop);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Failed to deliver notification {Loai} to {VaiTro} {MaNguoiNhan}.", job.Loai, job.VaiTro, job.MaNguoiNhan);
            }
        }
    }
}
