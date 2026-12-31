using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.DTOs.Auth;
using StillGood.Api.V2.DTOs.Stores;
using StillGood.Api.V2.DTOs.Common;
using StillGood.Api.V2.Options;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class SellerResubmissionTests
{
    public static async Task Run()
    {
        // Fixed isolated test database; every fixture and mutation is rolled back.
        await using var db=new V2DbContext(new DbContextOptionsBuilder<V2DbContext>().UseSqlServer(
            "Server=localhost;Database=StillGoodQueryAudit_20261107;Integrated Security=True;TrustServerCertificate=True").Options);
        await using var tx=await db.Database.BeginTransactionAsync();
        var seller=await db.NguoiBan.FirstAsync(s => s.TrangThaiTaiKhoan=="ACTIVE" && db.NguoiMua.Any(b => b.TaiKhoan==s.TaiKhoan && b.TrangThai=="ACTIVE") && db.CuaHang.Any(c => c.MaNguoiBan==s.MaNguoiBan));
        var buyer=await db.NguoiMua.SingleAsync(b => b.TaiKhoan==seller.TaiKhoan);
        var shop=await db.CuaHang.Where(c => c.MaNguoiBan==seller.MaNguoiBan).OrderBy(c => c.MaCuaHang).FirstAsync();
        seller.TrangThaiXetDuyet="REJECTED"; seller.LyDoTuChoi="Update document";
        seller.Email="audit_"+Guid.NewGuid().ToString("N")+"@test.invalid";
        seller.SDT="09"+Random.Shared.Next(10000000,99999999);
        seller.CCCD="099"+Random.Shared.Next(100000000,999999999);
        seller.AnhCCCDMatTruoc=$"private/seller/{seller.MaNguoiBan}/front.png";
        seller.AnhCCCDMatSau=$"private/seller/{seller.MaNguoiBan}/back.png";
        shop.TrangThaiXetDuyet="REJECTED"; shop.HinhAnhGiayPhep=$"private/seller/{seller.MaNguoiBan}/license.png";
        await db.SaveChangesAsync();
        var front=seller.AnhCCCDMatTruoc; var back=seller.AnhCCCDMatSau; var license=shop.HinhAnhGiayPhep;
        var profile=new ProfileService(db);
        var json=JsonSerializer.SerializeToElement(await profile.Profile(new RequestActor(buyer.MaNguoiMua,"Buyer"),default));
        var application=json.GetProperty("sellerApplication");
        Check(application.GetProperty("CCCD").GetString()==seller.CCCD,"own buyer profile restores seller citizen ID");
        Check(application.GetProperty("AnhCCCDMatTruoc").GetString()==front,"own buyer profile restores saved identity images");
        Check(application.GetProperty("store").GetProperty("MaCuaHang").GetInt32()==shop.MaCuaHang,"application restores original store");
        Check(application.GetProperty("store").GetProperty("DiaChi").GetString()==shop.DiaChi,"application restores original address");
        Check(!json.GetRawText().Contains("MatKhauHash"),"application response excludes password hashes");
        var other=await db.NguoiMua.AsNoTracking().FirstAsync(b => b.MaNguoiMua!=buyer.MaNguoiMua);
        var otherJson=JsonSerializer.SerializeToElement(await profile.Profile(new RequestActor(other.MaNguoiMua,"Buyer"),default));
        Check(otherJson.GetProperty("sellerApplication").ValueKind==JsonValueKind.Null || otherJson.GetProperty("sellerApplication").GetProperty("CCCD").GetString()!=seller.CCCD,"another buyer cannot retrieve this application");
        var auth=new AuthService(db,Options.Create(new JwtOptions { SecretKey=new string('q',64),Issuer="audit",Audience="audit" }),new TokenRevocations());
        await auth.RegisterSeller(new RequestActor(buyer.MaNguoiMua,"Buyer"),new RegisterSellerRequest(seller.Email!,seller.SDT!,seller.CCCD!),default);
        Check(seller.TrangThaiXetDuyet=="PENDING" && seller.LyDoTuChoi==null,"rejected application returns to pending review");
        Check(seller.AnhCCCDMatTruoc==front && seller.AnhCCCDMatSau==back,"resubmission without new images preserves both saved images");
        var storeCount=await db.CuaHang.CountAsync(c => c.MaNguoiBan==seller.MaNguoiBan);
        await new StoreService(db,new OwnershipService(db)).Update(new RequestActor(seller.MaNguoiBan,"Seller"),shop.MaCuaHang,
            new StoreRequest(shop.TenCuaHang,shop.DiaChi,shop.MaSoThue,HinhAnh:shop.HinhAnh,MoTa:shop.MoTa,HinhAnhGiayPhep:license,KinhDo:shop.KinhDo,ViDo:shop.ViDo,Hotline:shop.Hotline,GioLamViec:shop.GioLamViec,LoaiHinhKinhDoanh:shop.LoaiHinhKinhDoanh),default);
        Check(shop.TrangThaiXetDuyet=="PENDING" && shop.HinhAnhGiayPhep==license,"resubmitted store retains its business license");
        Check(await db.CuaHang.CountAsync(c => c.MaNguoiBan==seller.MaNguoiBan)==storeCount,"resubmission updates existing store without duplication");
        seller.TrangThaiXetDuyet="PENDING";
        await db.SaveChangesAsync();
        await auth.RegisterSeller(new RequestActor(buyer.MaNguoiMua,"Buyer"),new RegisterSellerRequest(seller.Email!,seller.SDT!,seller.CCCD!,FrontImage:$"private/seller/{seller.MaNguoiBan}/pending-front.png"),default);
        Check(seller.AnhCCCDMatTruoc!=front && seller.TrangThaiXetDuyet=="PENDING","pending incomplete application can save updated identity images");
        seller.TrangThaiXetDuyet="REQUIRES_UPDATE";
        await db.SaveChangesAsync();
        await auth.RegisterSeller(new RequestActor(buyer.MaNguoiMua,"Buyer"),new RegisterSellerRequest(seller.Email!,seller.SDT!,seller.CCCD!,FrontImage:$"private/seller/{seller.MaNguoiBan}/new-front.png"),default);
        Check(seller.AnhCCCDMatTruoc!=front && seller.AnhCCCDMatSau==back,"replacing front image preserves unchanged back image");
        var reviewer=await db.NhanVien.FirstAsync();
        var actor=new RequestActor(reviewer.MaNhanVien,"Admin");
        var approval=new ApprovalService(db);
        var shops=await db.CuaHang.Where(c => c.MaNguoiBan==seller.MaNguoiBan).ToListAsync();
        foreach(var item in shops) { item.TrangThaiXetDuyet="PENDING"; item.TrangThaiHoatDong="INACTIVE"; item.HinhAnhGiayPhep=license; }
        seller.TrangThaiXetDuyet="APPROVED";
        await db.SaveChangesAsync();
        var reviewRows=JsonSerializer.SerializeToElement(await approval.Sellers(actor,default));
        var reviewRow=reviewRows.EnumerateArray().First(r => r.GetProperty("MaNguoiBan").GetInt32()==seller.MaNguoiBan);
        Check(reviewRow.GetProperty("stores").GetArrayLength()==shops.Count,"approved seller with pending stores appears with combined application");
        Check(!reviewRow.GetRawText().Contains("MatKhauHash"),"combined application excludes credentials");
        seller.TrangThaiXetDuyet="PENDING";
        shop.HinhAnhGiayPhep=null;
        await db.SaveChangesAsync();
        var blocked=false;
        try { await approval.Seller(actor,seller.MaNguoiBan,new StatusRequest("APPROVED"),default); }
        catch(Exception e) when (e.GetType().Name=="ApiException") { blocked=true; }
        Check(blocked && seller.TrangThaiXetDuyet=="PENDING" && shops.All(c => c.TrangThaiXetDuyet=="PENDING"),"missing license blocks entire approval without partial updates");
        shop.HinhAnhGiayPhep=license;
        await db.SaveChangesAsync();
        await approval.Seller(actor,seller.MaNguoiBan,new StatusRequest("APPROVED"),default);
        Check(seller.TrangThaiXetDuyet=="APPROVED" && shops.All(c => c.TrangThaiXetDuyet=="APPROVED" && c.TrangThaiHoatDong=="ACTIVE"),"one approval activates seller and all pending stores");
        foreach(var status in new[]{"REJECTED","REQUIRES_UPDATE"}) {
            await approval.Seller(actor,seller.MaNguoiBan,new StatusRequest(status,"Update documents"),default);
            Check(seller.TrangThaiXetDuyet==status && shops.All(c => c.TrangThaiXetDuyet==status && c.TrangThaiHoatDong=="INACTIVE" && c.LyDoTuChoi=="Update documents"),"combined decision propagates "+status);
        }
        await approval.Store(actor,shop.MaCuaHang,new StatusRequest("APPROVED"),default);
        Check(seller.TrangThaiXetDuyet=="APPROVED" && shops.All(c => c.TrangThaiXetDuyet=="APPROVED"),"store approval endpoint uses the same combined decision");
        await tx.RollbackAsync();
        Console.WriteLine("Seller resubmission audit passed; test transaction rolled back.");
    }
    private static void Check(bool ok,string name) { if(!ok) throw new Exception(name); Console.WriteLine("PASS "+name); }
}
