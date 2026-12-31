using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class NotificationService(V2DbContext db, NotificationQueue queue) : INotificationService
{
    public void SendNotification(string vaiTro, int maNguoiNhan, string loai, object data)
    {
        var payload = JsonSerializer.SerializeToNode(data) as JsonObject ?? new JsonObject();
        var (tieuDe, noiDung, amThanh) = NotificationEvents.Build(loai, payload);
        queue.Enqueue(new NotificationJob(vaiTro, maNguoiNhan, loai, tieuDe, noiDung, payload.ToJsonString(), amThanh));
    }

    public async Task<object> List(RequestActor actor, bool unreadOnly, int limit, CancellationToken ct)
    {
        var vaiTro = Routing(actor);
        var q = db.ThongBao.AsNoTracking().Where(x => x.VaiTroNhan == vaiTro && x.MaNguoiNhan == actor.Id);
        if (unreadOnly)
            q = q.Where(x => !x.DaDoc);
        var items = await q.OrderByDescending(x => x.ThoiGianTao).Take(Math.Clamp(limit, 1, 100)).ToListAsync(ct);
        var unread = await db.ThongBao.CountAsync(x => x.VaiTroNhan == vaiTro && x.MaNguoiNhan == actor.Id && !x.DaDoc, ct);
        return new { unread, items };
    }

    public async Task MarkRead(RequestActor actor, long id, CancellationToken ct)
    {
        var vaiTro = Routing(actor);
        var row = await db.ThongBao.SingleOrDefaultAsync(x => x.MaThongBao == id && x.VaiTroNhan == vaiTro && x.MaNguoiNhan == actor.Id, ct)
            ?? throw new ApiException(404, "Notification not found.");
        row.DaDoc = true;
        await db.SaveChangesAsync(ct);
    }

    public async Task MarkAllRead(RequestActor actor, CancellationToken ct)
    {
        var vaiTro = Routing(actor);
        await db.ThongBao.Where(x => x.VaiTroNhan == vaiTro && x.MaNguoiNhan == actor.Id && !x.DaDoc)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.DaDoc, true), ct);
    }

    private static string Routing(RequestActor actor) =>
        NotificationRouting.RoleFor(actor.Role) ?? throw new ApiException(403, "Chỉ người mua hoặc người bán nhận thông báo.");
}
