namespace StillGood.Api.V2.Services.Interfaces;

public interface IInventoryService
{
    Task<object> Alerts(RequestActor actor, CancellationToken ct);
    Task<object> Scan(RequestActor actor, CancellationToken ct);
    Task<int> ScanAll(CancellationToken ct);
    Task<object> Dispose(RequestActor actor, int id, DisposalRequest r, CancellationToken ct);
}

