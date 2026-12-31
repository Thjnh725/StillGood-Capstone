using System.Linq.Expressions;
using System.Reflection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Query;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Services.Implementations;

internal static class ReviewScopeTests
{
    public static void Run()
    {
        using var db = new V2DbContext(new DbContextOptionsBuilder<V2DbContext>()
            .UseSqlServer("Server=localhost;Database=NotConnected;Integrated Security=true;TrustServerCertificate=true").Options);
        var service = new ReviewService(db, null!);
        var query = (IQueryable<DanhGiaSanPham>)typeof(ReviewService)
            .GetMethod("OrderProductReviews", BindingFlags.Instance | BindingFlags.NonPublic)!
            .Invoke(service, [9597, 7])!;
        var sql = query.Where(x => x.MaNguoiMua == 1).ToQueryString();
        if (!sql.Contains("MaDonHang") || !sql.Contains("9597") || !sql.Contains("MaSanPham"))
            throw new Exception("SQL must filter reviews by order and product");
        var reviews = new List<DanhGiaSanPham> {
            new() { MaChiTietDonHang = 10, MaNguoiMua = 1 },
            new() { MaChiTietDonHang = 20, MaNguoiMua = 2 },
            new() { MaChiTietDonHang = 22, MaNguoiMua = 1 }
        };
        var sources = new Dictionary<Type, IQueryable> {
            [typeof(DanhGiaSanPham)] = reviews.AsQueryable(),
            [typeof(ChiTietDonHang)] = new[] {
                new ChiTietDonHang { MaChiTietDonHang = 10, MaDonHang = 9596, MaLo = 1 },
                new ChiTietDonHang { MaChiTietDonHang = 20, MaDonHang = 9597, MaLo = 1 },
                new ChiTietDonHang { MaChiTietDonHang = 21, MaDonHang = 9597, MaLo = 2 },
                new ChiTietDonHang { MaChiTietDonHang = 22, MaDonHang = 9597, MaLo = 3 }
            }.AsQueryable(),
            [typeof(LoSanPham)] = new[] {
                new LoSanPham { MaLo = 1, MaSanPham = 7 },
                new LoSanPham { MaLo = 2, MaSanPham = 7 },
                new LoSanPham { MaLo = 3, MaSanPham = 8 }
            }.AsQueryable()
        };
        bool AlreadyReviewed() => Expression.Lambda<Func<IQueryable<DanhGiaSanPham>>>(
            new FixtureSources(sources).Visit(query.Expression)!).Compile()().Any(x => x.MaNguoiMua == 1);
        if (AlreadyReviewed()) throw new Exception("Earlier order, different buyer, and different product must not block review");
        reviews.Add(new() { MaChiTietDonHang = 21, MaNguoiMua = 1, TrangThai = "HIDDEN" });
        if (!AlreadyReviewed()) throw new Exception("Same product in another lot of the same order must block duplicate review, including hidden reviews");
        Console.WriteLine("PASS review scope: repeat purchase allowed; same-order duplicate blocked across lots; buyer/product isolation; SQL translates");
    }

    private sealed class FixtureSources(Dictionary<Type, IQueryable> sources) : ExpressionVisitor
    {
        protected override Expression VisitExtension(Expression node) => node is EntityQueryRootExpression root
            ? sources[root.EntityType.ClrType].Expression : base.VisitExtension(node);
    }
}
