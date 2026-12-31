namespace StillGood.Api.V2.Services.Interfaces;

public interface IReviewService
{
    Task<object> StoreProducts(RequestActor actor, int storeId, string? search, string sort, int page, int pageSize, CancellationToken ct);
    Task<object> StoreProductReviews(RequestActor actor, int storeId, int productId, byte? stars, bool hasMedia, string sort, int page, int pageSize, CancellationToken ct);
    Task<object> Get(RequestActor actor, int productId, byte? stars, bool? hasMedia, CancellationToken ct);
    Task<object> ForStore(RequestActor actor, int storeId, byte? stars, int page, int pageSize, CancellationToken ct);
    Task<DanhGiaSanPham> Create(RequestActor actor, ReviewRequest r, CancellationToken ct);
    Task Report(RequestActor actor, int id, ReviewReportRequest r, CancellationToken ct);
    Task<object> Reports(RequestActor actor, CancellationToken ct);
    Task Moderate(RequestActor actor, int id, ReviewModerationRequest r, CancellationToken ct);
}

