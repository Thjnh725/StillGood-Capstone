namespace StillGood.Api.V2.Services.Interfaces;

// Where proof-of-delivery bytes live. Never served directly from disk or a public URL.
public interface IProofStorage
{
    string Provider { get; }
    Task Save(string key, byte[] content, CancellationToken ct);
    Task<Stream?> Open(string key, CancellationToken ct);
}

public sealed record ProofFile(Stream Content, string ContentType, long Length);

public interface IDeliveryProofService
{
    // The assigned shipper attaches a photo to the delivery attempt that is in progress. The file is validated
    // (size, declared type, real image signature) and stored under a server-generated key.
    Task<object> Upload(RequestActor actor, string maVanDon, byte[] content, string? declaredContentType, DateTime? capturedAt, CancellationToken ct);
    // Streams a proof to someone allowed to see it: the buyer of the order, the shop owner, the assigned shipper, admin/staff.
    Task<ProofFile> Open(RequestActor actor, long proofId, CancellationToken ct);
    Task Remove(RequestActor actor, string maVanDon, long proofId, CancellationToken ct);
}
