namespace StillGood.Api.V2.Services.Interfaces;

public interface ICategoryService
{
    Task<object> Get(RequestActor actor, CancellationToken ct, bool includeInactive = false, bool includeStoreCategories = false);
    Task<DanhMuc> Create(RequestActor actor, CategoryRequest r, CancellationToken ct);
    Task Update(RequestActor actor, int id, CategoryRequest r, CancellationToken ct);
    Task Delete(RequestActor actor, int id, CancellationToken ct);
}

