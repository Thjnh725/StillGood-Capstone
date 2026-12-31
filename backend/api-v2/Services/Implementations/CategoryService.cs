using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class CategoryService(V2DbContext db, IOwnershipService ownership) : ICategoryService
{

    public async Task<object> Get(RequestActor actor, CancellationToken ct, bool includeInactive = false, bool includeStoreCategories = false)
    {
        var q = db.DanhMuc.AsQueryable();
        if (includeStoreCategories)
        {
            Require(actor.Role is "Admin" or "Staff", "Không có quyền xem danh mục của toàn bộ cửa hàng.", 403);
            if (!includeInactive) q = q.Where(x => x.TrangThai);
            return await (from category in q.AsNoTracking()
                          join store in db.CuaHang.AsNoTracking() on category.MaCuaHang equals (int?)store.MaCuaHang into stores
                          from store in stores.DefaultIfEmpty()
                          orderby category.TenDanhMuc, category.MaDanhMuc
                          select new { category.MaDanhMuc, category.TenDanhMuc, category.MoTa, category.TrangThai, category.MaCuaHang,
                              TenCuaHang = store == null ? null : store.TenCuaHang }).ToListAsync(ct);
        }
        if (!includeInactive || actor.Role is not ("Admin" or "Staff"))
            q = q.Where(x => x.TrangThai);
        if (actor.IsInRole("Seller"))
        {
            var storeIds = db.CuaHang.Where(s => s.MaNguoiBan == actor.Id).Select(s => s.MaCuaHang);
            q = q.Where(x => x.MaCuaHang == null || storeIds.Contains(x.MaCuaHang!.Value));
        }
        else
            q = q.Where(x => x.MaCuaHang == null);
        return await q.AsNoTracking().OrderBy(x => x.TenDanhMuc).ThenBy(x => x.MaDanhMuc).ToListAsync(ct);
    }

    public async Task<DanhMuc> Create(RequestActor actor, CategoryRequest r, CancellationToken ct)
    {
        Require(actor.Role is "Admin" or "Seller", "Không có quyền quản lý danh mục.", 403);
        var name = r.TenDanhMuc.Trim();
        Require(name.Length > 0, "Vui lòng nhập tên danh mục.");
        int? storeId = null;
        if (actor.IsInRole("Seller"))
        {
            Require(r.MaCuaHang.HasValue, "Vui lòng chọn cửa hàng cho danh mục mới.");
            await ownership.OwnedStore(r.MaCuaHang!.Value, actor.Id, ct);
            storeId = r.MaCuaHang;
        }
        Require(!await db.DanhMuc.AnyAsync(x => x.MaCuaHang == storeId && x.TenDanhMuc == name, ct), "Tên danh mục đã tồn tại trong phạm vi này.", 409);
        var category = new DanhMuc { MaCuaHang = storeId, TenDanhMuc = name, MoTa = r.MoTa?.Trim(), TrangThai = true };
        db.DanhMuc.Add(category);
        await db.SaveChangesAsync(ct);
        return category;
    }


    public async Task Update(RequestActor actor, int id, CategoryRequest r, CancellationToken ct)
    {
        Require(actor.Role is "Admin" or "Seller", "Không có quyền quản lý danh mục.", 403);
        Require(!r.TrangThai.HasValue || actor.Role == "Admin", "Chỉ quản trị viên được thay đổi trạng thái tại đây.", 403);
        var c = await db.DanhMuc.FindAsync([id], ct) ?? throw new ApiException(404, "Category not found.");
        if (actor.IsInRole("Seller"))
        {
            Require(c.MaCuaHang.HasValue, "Không thể sửa danh mục dùng chung toàn sàn.", 403);
            await ownership.OwnedStore(c.MaCuaHang!.Value, actor.Id, ct);
        }
        var name = r.TenDanhMuc.Trim();
        Require(name.Length > 0, "Vui lòng nhập tên danh mục.");
        Require(!await db.DanhMuc.AnyAsync(x => x.MaDanhMuc != id && x.MaCuaHang == c.MaCuaHang && x.TenDanhMuc == name, ct), "Tên danh mục đã tồn tại trong phạm vi này.", 409);
        c.TenDanhMuc = name;
        c.MoTa = r.MoTa?.Trim();
        if (r.TrangThai.HasValue) c.TrangThai = r.TrangThai.Value;
        await db.SaveChangesAsync(ct);
        return;
    }


    public async Task Delete(RequestActor actor, int id, CancellationToken ct)
    {
        if (actor.IsInRole("Seller"))
        {
            var c = await db.DanhMuc.FindAsync([id], ct) ?? throw new ApiException(404, "Category not found.");
            Require(c.MaCuaHang.HasValue, "Không thể xóa danh mục dùng chung toàn sàn.", 403);
            await ownership.OwnedStore(c.MaCuaHang!.Value, actor.Id, ct);
        }
        await db.DanhMuc.Where(x => x.MaDanhMuc == id).ExecuteUpdateAsync(s => s.SetProperty(x => x.TrangThai, false), ct);
        return;
    }


}

