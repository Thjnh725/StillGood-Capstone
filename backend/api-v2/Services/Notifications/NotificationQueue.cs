using System.Threading.Channels;
namespace StillGood.Api.V2.Services.Notifications;

public sealed record NotificationJob(string VaiTro, int MaNguoiNhan, string Loai, string TieuDe, string NoiDung, string DuLieu, string? AmThanh, long? PersistedId = null);

// In-process queue so checkout and status changes never wait on the database
// or SignalR. Trade-off: jobs queued but not yet persisted are lost on restart;
// expiry scans persist inbox rows transactionally first and pass PersistedId (only the delivery hint is volatile).
// swap for RabbitMQ/BullMQ-style durable infrastructure if that matters.
public sealed class NotificationQueue
{
    private readonly Channel<NotificationJob> channel = Channel.CreateUnbounded<NotificationJob>(new UnboundedChannelOptions { SingleReader = true });

    public void Enqueue(NotificationJob job) => channel.Writer.TryWrite(job);

    public ChannelReader<NotificationJob> Reader => channel.Reader;
}
