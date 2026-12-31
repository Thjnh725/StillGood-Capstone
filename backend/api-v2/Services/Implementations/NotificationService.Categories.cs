using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class NotificationService
{
    private IQueryable<CategorizedNotification> Categorized(RequestActor actor)
    {
        var role = Routing(actor);
        return db.ThongBao.AsNoTracking().Where(n => n.VaiTroNhan == role && n.MaNguoiNhan == actor.Id)
            .Select(NotificationCategories.Projection);
    }

    public async Task<object> Overview(RequestActor actor, CancellationToken ct)
    {
        var query = Categorized(actor);
        var counts = await query.GroupBy(n => n.Category)
            .Select(g => new { category = g.Key, total = g.Count(), unread = g.Count(n => !n.Notification.DaDoc) }).ToListAsync(ct);
        var groups = new List<object>();
        foreach (var group in counts)
        {
            var latest = await query.Where(n => n.Category == group.category)
                .OrderByDescending(n => n.Notification.ThoiGianTao).ThenByDescending(n => n.Notification.MaThongBao)
                .Select(n => n.Notification).FirstAsync(ct);
            groups.Add(new { group.category, group.total, group.unread, latest });
        }
        var items = await query.OrderByDescending(n => n.Notification.ThoiGianTao).ThenByDescending(n => n.Notification.MaThongBao)
            .Select(n => n.Notification).Take(5).ToListAsync(ct);
        return new { unread = counts.Sum(g => g.unread), groups, items };
    }

    public async Task<object> History(RequestActor actor, string category, int page, int pageSize, CancellationToken ct)
    {
        Guard.Require(NotificationCategories.Keys.Contains(category), "Nhóm thông báo không hợp lệ.");
        Guard.Require(page >= 1 && pageSize is >= 1 and <= 100, "Phân trang không hợp lệ.");
        var query = Categorized(actor).Where(n => n.Category == category).Select(n => n.Notification);
        var total = await query.CountAsync(ct);
        var unread = await query.CountAsync(n => !n.DaDoc, ct);
        var items = await query.OrderByDescending(n => n.ThoiGianTao).ThenByDescending(n => n.MaThongBao)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new { category, page, pageSize, total, unread, items };
    }

    public async Task MarkCategoryRead(RequestActor actor, string category, CancellationToken ct)
    {
        Guard.Require(NotificationCategories.Keys.Contains(category), "Nhóm thông báo không hợp lệ.");
        var ids = Categorized(actor).Where(n => n.Category == category).Select(n => n.Notification.MaThongBao);
        await db.ThongBao.Where(n => ids.Contains(n.MaThongBao) && !n.DaDoc)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.DaDoc, true), ct);
    }
}
