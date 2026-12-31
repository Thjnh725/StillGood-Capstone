namespace StillGood.Api.V2.Services.Interfaces;

public interface IPaymentService
{
    Task<object> Get(RequestActor actor, Guid id, CancellationToken ct);
    Task<object> MockSimulate(RequestActor actor, MockSimulateRequest r, CancellationToken ct);
}

