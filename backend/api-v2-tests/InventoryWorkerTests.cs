using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.DTOs.Inventory;
using StillGood.Api.V2.Hubs;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Interfaces;
using StillGood.Api.V2.Services.Notifications;

internal static class InventoryWorkerTests
{
    private sealed class InventoryProbe : IInventoryService
    {
        public int Calls;
        public readonly TaskCompletionSource SecondPass = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public Task<int> ScanAll(CancellationToken ct)
        {
            if (Interlocked.Increment(ref Calls) == 1) throw new InvalidOperationException("simulated first-pass failure");
            SecondPass.TrySetResult();
            return Task.FromResult(0);
        }
        public Task<object> Alerts(RequestActor actor, CancellationToken ct) => throw new NotSupportedException();
        public Task<object> Scan(RequestActor actor, CancellationToken ct) => throw new NotSupportedException();
        public Task<object> Dispose(RequestActor actor, int id, DisposalRequest r, CancellationToken ct) => throw new NotSupportedException();
    }

    public static async Task Scheduling()
    {
        var probe = new InventoryProbe();
        var services = new ServiceCollection().AddSingleton<IInventoryService>(probe);
        await using var provider = services.BuildServiceProvider();
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            { ["Workers:InventoryExpiryIntervalSeconds"] = "5" }).Build();
        using var worker = new InventoryExpiryWorker(provider.GetRequiredService<IServiceScopeFactory>(), config,
            NullLogger<InventoryExpiryWorker>.Instance);
        await worker.StartAsync(default);
        await probe.SecondPass.Task.WaitAsync(TimeSpan.FromSeconds(15));
        await worker.StopAsync(default);
        if (probe.Calls < 2) throw new Exception("Worker did not retry");
        Console.WriteLine("PASS hosted expiry worker starts automatically and retries on next timer tick after failure");
    }

    private sealed class PushProbe : IPushSender
    {
        public readonly TaskCompletionSource Delivered = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public Task SendAsync(string role, int id, string title, string body, CancellationToken ct)
        {
            Delivered.TrySetResult();
            return Task.CompletedTask;
        }
    }

    public static async Task PersistedDelivery(DbContextOptions<V2DbContext> options)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSignalR(); // isolated hub, no real connected users
        services.AddScoped(_ => new V2DbContext(options));
        await using var provider = services.BuildServiceProvider();
        await using var db = new V2DbContext(options);
        var count = await db.ThongBao.CountAsync();
        var row = await db.ThongBao.AsNoTracking().FirstAsync(x => x.Loai == "HAN_SU_DUNG_SAME_DAY");
        var queue = new NotificationQueue();
        var push = new PushProbe();
        queue.Enqueue(new(row.VaiTroNhan, row.MaNguoiNhan, row.Loai, row.TieuDe, row.NoiDung, row.DuLieu!, null, row.MaThongBao));
        using var worker = new NotificationWorker(queue, provider.GetRequiredService<IServiceScopeFactory>(),
            provider.GetRequiredService<IHubContext<NotificationHub>>(), push, NullLogger<NotificationWorker>.Instance);
        await worker.StartAsync(default);
        await push.Delivered.Task.WaitAsync(TimeSpan.FromSeconds(10));
        await worker.StopAsync(default);
        if (await db.ThongBao.CountAsync() != count) throw new Exception("Persisted notification was inserted again");
        Console.WriteLine("PASS notification worker delivers persisted alert without inserting duplicate inbox row (isolated hub/mock push)");
    }
}
