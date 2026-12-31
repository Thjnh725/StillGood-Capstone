namespace StillGood.Api.V2.Services.Interfaces;

public interface IMoMoPaymentService
{
    Task<object> Create(Guid groupId, int buyerId, CancellationToken ct);
    Task Notify(MomoIpn request, CancellationToken ct);
    // Recovery worker, safe mode: queries MoMo about payments whose Create lease ran out. Changes no payment, order or money.
    Task<int> ReconcileStaleInitiations(DateTime now, CancellationToken ct);
}

