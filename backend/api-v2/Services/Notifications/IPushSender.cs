namespace StillGood.Api.V2.Services.Notifications;

// Out-of-app push (FCM). Device-token registration and Firebase service-account
// credentials are needed before a real sender can be wired in; until then this no-op
// keeps the in-app (SignalR) path complete on its own.
public interface IPushSender
{
    Task SendAsync(string vaiTro, int maNguoiNhan, string tieuDe, string noiDung, CancellationToken ct);
}

public sealed class NoOpPushSender : IPushSender
{
    public Task SendAsync(string vaiTro, int maNguoiNhan, string tieuDe, string noiDung, CancellationToken ct) => Task.CompletedTask;
}
