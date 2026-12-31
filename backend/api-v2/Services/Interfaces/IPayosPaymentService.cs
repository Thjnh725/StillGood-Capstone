using System.Text.Json;
namespace StillGood.Api.V2.Services.Interfaces;
public interface IPayosPaymentService
{
    Task<object> Create(Guid groupId, int buyerId, CancellationToken ct);
    Task<object> Status(Guid groupId, int buyerId, CancellationToken ct);
    Task Notify(JsonElement payload, CancellationToken ct);
}
