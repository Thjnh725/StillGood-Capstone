namespace StillGood.Api.V2.Services.Interfaces;

public interface IRefundService
{
    Task<object> Get(RequestActor actor, int? maKhieuNai, CancellationToken ct);
    Task<HoanTien> Create(RequestActor actor, RefundRequest r, CancellationToken ct);
    Task Status(RequestActor actor, long id, RefundStatusRequest r, CancellationToken ct);
}

