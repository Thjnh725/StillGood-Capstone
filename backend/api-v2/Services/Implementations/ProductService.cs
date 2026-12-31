using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class ProductService(V2DbContext db, IOwnershipService ownership) : IProductService
{
    private IQueryable<SanPham> PublicProducts => db.SanPham.Where(p => p.TrangThai == "ACTIVE" && db.CuaHang.Any(s => s.MaCuaHang == p.MaCuaHang && s.TrangThaiHoatDong == "ACTIVE" && s.TrangThaiXetDuyet == "APPROVED" && db.NguoiBan.Any(b => b.MaNguoiBan == s.MaNguoiBan && b.TrangThaiTaiKhoan == "ACTIVE" && b.TrangThaiXetDuyet == "APPROVED")) && db.DanhMuc.Any(c => c.MaDanhMuc == p.MaDanhMuc && c.TrangThai));

    public async Task<SanPham> SaveProduct(int? id, int sellerId, ProductRequest r, CancellationToken ct)
    {
        await ownership.OwnedStore(r.MaCuaHang, sellerId, ct);
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (!id.HasValue)
        {
            var store = await Domain.StorePayoutPolicy.Lock(db, r.MaCuaHang, ct);
            if (Domain.StorePayoutPolicy.IsFrozen(store))
                throw new ApiException(409, "Cửa hàng đang bị áp dụng chế tài khóa, chưa thể thêm sản phẩm mới. Vui lòng chờ cửa hàng được mở khóa.", "STORE_PRODUCT_CREATION_BLOCKED");
        }
        Require(r.GiaGoc == Math.Truncate(r.GiaGoc), "Giá gốc phải là số nguyên, không chấp nhận số thập phân.");
        Require(await db.DanhMuc.AnyAsync(x => x.MaDanhMuc == r.MaDanhMuc && x.TrangThai && (x.MaCuaHang == null || x.MaCuaHang == r.MaCuaHang), ct), "Invalid category.");
        var p = id.HasValue ? await ownership.OwnedProduct(id.Value, sellerId, ct) : new SanPham { TrangThai = "ACTIVE" };
        var unit = Domain.ProductUnits.Validate(r.DonViTinh, id.HasValue ? p.DonViTinh : null);
        if (id.HasValue)
        {
            Require(p.MaCuaHang == r.MaCuaHang, "Cannot move product between stores.");
            Require(p.GiaGoc == r.GiaGoc || !await db.LoSanPham.AnyAsync(x => x.MaSanPham == p.MaSanPham, ct), "Base price changes with existing lots require a dedicated repricing workflow.", 409);
        }
        p.MaCuaHang = r.MaCuaHang;
        p.MaDanhMuc = r.MaDanhMuc;
        p.TenSanPham = r.TenSanPham;
        p.DonViTinh = unit;
        p.GiaGoc = r.GiaGoc;
        p.MaSKU = string.IsNullOrWhiteSpace(r.MaSKU) ? null : r.MaSKU.Trim();
        p.MoTa = string.IsNullOrWhiteSpace(r.MoTa) ? null : r.MoTa.Trim();
        p.HinhAnh = Integrations.AzureStorage.AzureStorageSettings.ToStoredImage(r.HinhAnh);
        p.ThuongHieu = string.IsNullOrWhiteSpace(r.ThuongHieu) ? null : r.ThuongHieu.Trim();
        p.TrongLuongGram = r.TrongLuongGram;
        p.UpdatedAt = DateTime.UtcNow;
        if (!id.HasValue)
            db.SanPham.Add(p);
        await db.SaveChangesAsync(ct);
        if (r.AnhPhu != null)
        {
            var urls = StillGood.Api.V2.Domain.FeedbackRules.Images(r.AnhPhu)
                .Select(x => Integrations.AzureStorage.AzureStorageSettings.ToStoredImage(x)!).Distinct().ToArray();
            db.HinhAnhSanPham.RemoveRange(await db.HinhAnhSanPham.Where(x => x.MaSanPham == p.MaSanPham).ToListAsync(ct));
            for (byte i = 0; i < urls.Length; i++)
                db.HinhAnhSanPham.Add(new HinhAnhSanPham { MaSanPham = p.MaSanPham, Url = urls[i], ThuTu = i });
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return p;
    }

    public async Task<object> Get(
        RequestActor actor,
        string? search,
        int? categoryId,
        int page = 1,
        int pageSize = 20,
        CancellationToken ct = default,
        int? storeId = null,
        string? sort = null,
        decimal? minDiscount = null,
        string? ids = null, int? minDays = null, int? maxDays = null, string? expiryLevel = null)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var now = DateTime.UtcNow;
        var expiryFilter = new ExpiryFilter(minDays, maxDays, string.IsNullOrWhiteSpace(expiryLevel) ? null : expiryLevel.Trim().ToUpperInvariant());
        expiryFilter.Validate();
        var eligibleLots = expiryFilter.Apply(db.LoSanPham.AsNoTracking().Where(l =>
            l.TrangThai == "ACTIVE" && l.HanSuDung > now && l.NgayNhap <= now && l.SoLuongTon > 0
            && (!l.LaGiaiCuuTrongNgay || l.ThoiGianGiaiCuuKetThuc > now)), now);
        var q = PublicProducts
            .Where(p => eligibleLots.Any(l => l.MaSanPham == p.MaSanPham))
            .AsNoTracking();

        if (ids != null)
        {
            var parsedIds = ids
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Select(s => int.TryParse(s, out var parsed) ? parsed : 0)
                .Where(id => id > 0)
                .Distinct()
                .Take(500)
                .ToArray();
            if (parsedIds.Length == 0)
                return new { page, pageSize, total = 0, items = Array.Empty<SanPham>() };
            q = q.Where(x => parsedIds.Contains(x.MaSanPham));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var tokens = search.Trim()
                .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Take(6)
                .ToArray();
            foreach (var token in tokens)
            {
                var t = token.Normalize(System.Text.NormalizationForm.FormC).Replace("đ", "d").Replace("Đ", "D");
                q = q.Where(x =>
                    EF.Functions.Collate(x.TenSanPham.Replace("đ", "d").Replace("Đ", "D"), "Latin1_General_100_CI_AI").Contains(t)
                    || (x.ThuongHieu != null && EF.Functions.Collate(x.ThuongHieu.Replace("đ", "d").Replace("Đ", "D"), "Latin1_General_100_CI_AI").Contains(t))
                    || db.CuaHang.Any(c => c.MaCuaHang == x.MaCuaHang && EF.Functions.Collate(c.TenCuaHang.Replace("đ", "d").Replace("Đ", "D"), "Latin1_General_100_CI_AI").Contains(t))
                    || db.DanhMuc.Any(d => d.MaDanhMuc == x.MaDanhMuc && EF.Functions.Collate(d.TenDanhMuc.Replace("đ", "d").Replace("Đ", "D"), "Latin1_General_100_CI_AI").Contains(t)));
            }
        }
        if (categoryId.HasValue)
            q = q.Where(x => x.MaDanhMuc == categoryId);
        if (storeId.HasValue)
            q = q.Where(x => x.MaCuaHang == storeId.Value);

        var sortMode = sort?.Trim().ToLowerInvariant() switch
        {
            "price" => "price",
            "discount" => "discount",
            "latest" => "latest",
            _ => "featured",
        };
        if (minDiscount is > 100)
            return new { page, pageSize, total = 0, items = Array.Empty<SanPham>() };

        var needsPricingEvaluation = (minDiscount is > 0) || sortMode is "discount" or "price";
        var sales = from line in db.ChiTietDonHang
                    join order in db.DonHang on line.MaDonHang equals order.MaDonHang
                    join lot in db.LoSanPham on line.MaLo equals lot.MaLo
                    where order.TrangThaiDonHang == "COMPLETED"
                    group line by lot.MaSanPham into g
                    select new { MaSanPham = g.Key, Sold = g.Sum(x => x.SoLuong) };
        if (!needsPricingEvaluation)
        {
            if (sortMode == "latest")
            {
                var total = await q.CountAsync(ct);
                var latestItems = await db.WithSoldCount(await q.OrderByDescending(x => x.MaSanPham).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct), ct);
                await db.WithCategoryNames(latestItems, ct);
                await db.WithLotPricing(latestItems, now, ct, expiryFilter);
                return new { page, pageSize, total, items = latestItems };
            }

            var soldLookup = await sales.ToDictionaryAsync(x => x.MaSanPham, x => x.Sold, ct);
            var matchedIds = await q.Select(x => x.MaSanPham).ToListAsync(ct);
            var totalCount = matchedIds.Count;
            var pagedIds = matchedIds
                .OrderByDescending(id => soldLookup.GetValueOrDefault(id))
                .ThenByDescending(id => id)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToArray();

            if (pagedIds.Length == 0)
                return new { page, pageSize, total = totalCount, items = Array.Empty<SanPham>() };

            var pagedEntities = await db.SanPham.AsNoTracking().Where(x => pagedIds.Contains(x.MaSanPham)).ToListAsync(ct);
            var entityById = pagedEntities.ToDictionary(x => x.MaSanPham);
            var featuredItems = pagedIds.Where(entityById.ContainsKey).Select(id => entityById[id]).ToList();
            await db.WithSoldCount(featuredItems, ct);
            await db.WithCategoryNames(featuredItems, ct);
            await db.WithLotPricing(featuredItems, now, ct, expiryFilter);
            return new { page, pageSize, total = totalCount, items = featuredItems };
        }

        var rows = await (
            from p in q
            join l in eligibleLots on p.MaSanPham equals l.MaSanPham
            where l.TrangThai == "ACTIVE"
                  && l.HanSuDung > now
                  && l.NgayNhap <= now
                  && l.SoLuongTon > 0
                  && (!l.LaGiaiCuuTrongNgay || l.ThoiGianGiaiCuuKetThuc > now)
            select new
            {
                p.MaSanPham,
                p.GiaGoc,
                l.MaLo,
                l.HanSuDung,
                l.NgayNhap,
                l.TuDongDieuChinhGia,
                l.GiaBanThuCong,
                l.PhanTramGiamThuCong,
                l.PhanTramGiamToiThieu,
                l.PhanTramGiamToiDa,
            }).ToListAsync(ct);

        var evaluated = rows
            .GroupBy(r => r.MaSanPham)
            .Select(g =>
            {
                var first = g.First();
                var prod = new SanPham { MaSanPham = first.MaSanPham, GiaGoc = first.GiaGoc };
                var best = g.Select(r =>
                {
                    var lot = new LoSanPham
                    {
                        MaLo = r.MaLo,
                        MaSanPham = r.MaSanPham,
                        HanSuDung = r.HanSuDung,
                        NgayNhap = r.NgayNhap,
                        TuDongDieuChinhGia = r.TuDongDieuChinhGia,
                        GiaBanThuCong = r.GiaBanThuCong,
                        PhanTramGiamThuCong = r.PhanTramGiamThuCong,
                        PhanTramGiamToiThieu = r.PhanTramGiamToiThieu,
                        PhanTramGiamToiDa = r.PhanTramGiamToiDa,
                    };
                    return new { r.MaLo, r.HanSuDung, Price = Pricing.Calculate(prod, lot, now) };
                })
                .OrderBy(x => x.Price.GiaBan)
                .ThenBy(x => x.HanSuDung)
                .ThenBy(x => x.MaLo)
                .First();
                return new { MaSanPham = first.MaSanPham, best.Price.GiaBan, best.Price.PhanTramGiam };
            });

        if (minDiscount is > 0)
            evaluated = evaluated.Where(x => x.PhanTramGiam >= minDiscount.Value);

        var soldByProduct = sortMode == "featured" ? await sales.ToDictionaryAsync(x => x.MaSanPham, x => x.Sold, ct) : new Dictionary<int, int>();
        var orderedIds = (sortMode switch
        {
            "price" => evaluated.OrderBy(x => x.GiaBan).ThenByDescending(x => x.MaSanPham),
            "discount" => evaluated.OrderByDescending(x => x.PhanTramGiam).ThenBy(x => x.GiaBan).ThenByDescending(x => x.MaSanPham),
            "featured" => evaluated.OrderByDescending(x => soldByProduct.GetValueOrDefault(x.MaSanPham)).ThenByDescending(x => x.MaSanPham),
            _ => evaluated.OrderByDescending(x => x.MaSanPham),
        }).Select(x => x.MaSanPham).ToList();

        var pricedTotal = orderedIds.Count;
        var pageIds = orderedIds.Skip((page - 1) * pageSize).Take(pageSize).ToArray();
        if (pageIds.Length == 0)
            return new { page, pageSize, total = pricedTotal, items = Array.Empty<SanPham>() };

        var fetched = await q.Where(x => pageIds.Contains(x.MaSanPham)).ToListAsync(ct);
        var byId = fetched.ToDictionary(x => x.MaSanPham);
        var pricedItems = pageIds.Where(byId.ContainsKey).Select(id => byId[id]).ToList();
        await db.WithSoldCount(pricedItems, ct);
        await db.WithCategoryNames(pricedItems, ct);
        await db.WithLotPricing(pricedItems, now, ct, expiryFilter);
        return new { page, pageSize, total = pricedTotal, items = pricedItems };
    }


    public async Task<object> Detail(RequestActor actor, int id, CancellationToken ct)
    {
        var snapshot = await PublicProducts.AsNoTracking().Where(x => x.MaSanPham == id)
            .Select(p => new
            {
                Product = p,
                CategoryName = db.DanhMuc.Where(c => c.MaDanhMuc == p.MaDanhMuc).Select(c => c.TenDanhMuc).FirstOrDefault(),
                SoldCount = (from line in db.ChiTietDonHang
                    join order in db.DonHang on line.MaDonHang equals order.MaDonHang
                    join lot in db.LoSanPham on line.MaLo equals lot.MaLo
                    where lot.MaSanPham == p.MaSanPham && order.TrangThaiDonHang == "COMPLETED"
                    select (int?)line.SoLuong).Sum() ?? 0
            }).SingleOrDefaultAsync(ct) ?? throw new ApiException(404, "Product not found.");
        var p = snapshot.Product;
        p.TenDanhMuc = snapshot.CategoryName;
        var now = DateTime.UtcNow;
        var lots = await db.LoSanPham.Where(x => x.MaSanPham == id && x.HanSuDung > now && x.NgayNhap <= now && x.SoLuongTon > 0 && x.TrangThai == "ACTIVE" && (!x.LaGiaiCuuTrongNgay || x.ThoiGianGiaiCuuKetThuc > now)).AsNoTracking().ToListAsync(ct);
        var soldCount = snapshot.SoldCount;
        var anhPhu = await db.HinhAnhSanPham.Where(x => x.MaSanPham == id).OrderBy(x => x.ThuTu).Select(x => x.Url).AsNoTracking().ToListAsync(ct);
        return new
        {
            product = p,
            soldCount,
            anhPhu,
            lots = lots.Where(x => Pricing.Sellable(x, now)).Select(x => new { x.MaLo, x.HanSuDung, x.LoaiHanSuDung, x.NgayHanSuDungTrenNhan, x.MaChinhSachHanSuDung, x.SoLuongTon, x.HinhAnh, price = Pricing.Calculate(p, x, now) })
        };
    }


    private IQueryable<SanPham> SellerProducts(int sellerId, int? storeId) => db.SanPham
        .Where(x => x.TrangThai != "DELETED" && db.CuaHang.Any(s => s.MaCuaHang == x.MaCuaHang && s.MaNguoiBan == sellerId))
        .Where(x => !storeId.HasValue || x.MaCuaHang == storeId.Value).AsNoTracking();

    public async Task<object> Mine(RequestActor actor, int page = 1, int pageSize = 50, CancellationToken ct = default, int? storeId = null)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var id = actor.Id;
        if (storeId.HasValue)
            Guard.Require(await db.CuaHang.AnyAsync(x => x.MaCuaHang == storeId.Value && x.MaNguoiBan == id, ct), "Cửa hàng không thuộc tài khoản người bán hiện tại.", 403);
        var q = SellerProducts(id, storeId);
        var total = await q.CountAsync(ct);
        var products = await q.OrderByDescending(x => x.MaSanPham).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        var productIds = products.Select(x => x.MaSanPham).ToArray();
        var images = await db.HinhAnhSanPham.Where(x => productIds.Contains(x.MaSanPham)).OrderBy(x => x.ThuTu).AsNoTracking().ToListAsync(ct);
        var byProduct = images.ToLookup(x => x.MaSanPham);
        return new
        {
            page,
            pageSize,
            total,
            items = products.Select(p => new
            {
                p.MaSanPham, p.MaDanhMuc, p.MaCuaHang, p.MaSKU, p.TenSanPham, p.ThuongHieu, p.DonViTinh, p.MoTa,
                p.HinhAnh, p.GiaGoc, p.TrongLuongGram, p.DiemDanhGiaTrungBinh, p.SoLuotDanhGia, p.TrangThai, p.CreatedAt, p.UpdatedAt,
                AnhPhu = byProduct[p.MaSanPham].Select(x => x.Url).ToList()
            })
        };
    }


    public async Task Status(RequestActor actor, int id, StatusRequest r, CancellationToken ct)
    {
        Guard.Require(r.TrangThai is "DRAFT" or "ACTIVE" or "INACTIVE" or "DELETED", "Invalid product status.");
        var seller = actor.Id;
        var p = await ownership.OwnedProduct(id, seller, ct);
        if (r.TrangThai == "ACTIVE")
            await ownership.OwnedStore(p.MaCuaHang, seller, ct, true);
        p.TrangThai = r.TrangThai;
        p.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return;
    }


}
