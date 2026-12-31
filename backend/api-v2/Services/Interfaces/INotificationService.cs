namespace StillGood.Api.V2.Services.Interfaces;

public interface INotificationService
{
    Task<object> Overview(RequestActor actor, CancellationToken ct);
    Task<object> History(RequestActor actor, string category, int page, int pageSize, CancellationToken ct);
    Task MarkCategoryRead(RequestActor actor, string category, CancellationToken ct);
    void SendNotification(string vaiTro, int maNguoiNhan, string loai, object data);
    Task<object> List(RequestActor actor, bool unreadOnly, int limit, CancellationToken ct);
    Task MarkRead(RequestActor actor, long id, CancellationToken ct);
    Task MarkAllRead(RequestActor actor, CancellationToken ct);
}
