using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class CartService(V2DbContext db, IAvailabilityService availability) : ICartService
{

    public async Task<object> Cart(int buyerId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var rows = await (from cart in db.GioHang
                          join item in db.ChiTietGioHang on cart.MaGioHang equals item.MaGioHang
                          join lot in db.LoSanPham on item.MaLo equals lot.MaLo
                          join p in db.SanPham on lot.MaSanPham equals p.MaSanPham
                          join store in db.CuaHang on p.MaCuaHang equals store.MaCuaHang
                          where cart.MaNguoiMua == buyerId
                          orderby item.MaChiTietGioHang descending
                          select new
                          {
                              item,
                              lot,
                              p,
                              store
                          }).AsNoTracking().ToListAsync(ct);
        var items = rows.Select(x => new
        {
            x.item.MaChiTietGioHang,
            x.item.MaLo,
            x.item.SoLuong,
            x.p.MaSanPham,
            x.p.MaCuaHang,
            x.store.TenCuaHang,
            x.p.TenSanPham,
            HinhAnh = x.lot.HinhAnh ?? x.p.HinhAnh,
            x.lot.HanSuDung,
            x.lot.LoaiHanSuDung,
            x.lot.NgayHanSuDungTrenNhan,
            x.lot.MaChinhSachHanSuDung,
            price = Pricing.Calculate(x.p, x.lot, now),
            available = Pricing.Sellable(x.lot, now) && x.p.TrangThai == "ACTIVE" && x.lot.SoLuongTon >= x.item.SoLuong,
            hanNhanToiDa = StillGood.Api.V2.Domain.PickupRules.CheckoutDeadline([x.lot], now),
            x.p.TrongLuongGram
        }).ToList();
        return new
        {
            items,
            tongTien = items.Sum(x => x.price.GiaBan * x.SoLuong)
        };
    }

    public async Task SetCart(int buyerId, CartRequest r, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var lot = await db.LoSanPham.SingleOrDefaultAsync(x => x.MaLo == r.MaLo, ct) ?? throw new ApiException(404, "Lot not found.");
        var p = await db.SanPham.SingleAsync(x => x.MaSanPham == lot.MaSanPham, ct);
        await availability.CheckSellable(lot, p, r.SoLuong, DateTime.UtcNow, ct);
        var cart = await db.GioHang.SingleOrDefaultAsync(x => x.MaNguoiMua == buyerId, ct);
        if (cart == null)
        {
            cart = new GioHang { MaNguoiMua = buyerId };
            db.GioHang.Add(cart);
            await db.SaveChangesAsync(ct);
        }
        var item = await db.ChiTietGioHang.SingleOrDefaultAsync(x => x.MaGioHang == cart.MaGioHang && x.MaLo == r.MaLo, ct);
        if (item == null)
        {
            item = new ChiTietGioHang { MaGioHang = cart.MaGioHang, MaLo = r.MaLo };
            db.ChiTietGioHang.Add(item);
        }
        item.SoLuong = r.SoLuong;
        item.DonGiaTaiThoiDiemThem = Pricing.Calculate(p, lot, DateTime.UtcNow).GiaBan;
        item.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task RemoveCart(int buyerId, int lotId, CancellationToken ct)
    {
        var ids = db.GioHang.Where(x => x.MaNguoiMua == buyerId).Select(x => x.MaGioHang);
        await db.ChiTietGioHang.Where(x => ids.Contains(x.MaGioHang) && x.MaLo == lotId).ExecuteDeleteAsync(ct);
    }

}

