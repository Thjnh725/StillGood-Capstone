using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Data;

public sealed class V2DbContext(DbContextOptions<V2DbContext> options) : DbContext(options)
{
    public DbSet<AuthSession> AuthSessions => Set<AuthSession>();
    public DbSet<BaoCaoDanhGia> BaoCaoDanhGia => Set<BaoCaoDanhGia>();
    public DbSet<QuyenHeThong> QuyenHeThong => Set<QuyenHeThong>();
    public DbSet<NhanVien> NhanVien => Set<NhanVien>();
    public DbSet<NguoiMua> NguoiMua => Set<NguoiMua>();
    public DbSet<NguoiBan> NguoiBan => Set<NguoiBan>();
    public DbSet<CuaHang> CuaHang => Set<CuaHang>();
    public DbSet<DanhMuc> DanhMuc => Set<DanhMuc>();
    public DbSet<SanPham> SanPham => Set<SanPham>();
    public DbSet<HinhAnhSanPham> HinhAnhSanPham => Set<HinhAnhSanPham>();
    public DbSet<LoSanPham> LoSanPham => Set<LoSanPham>();
    public DbSet<LichSuGia> LichSuGia => Set<LichSuGia>();
    public DbSet<DiaChiNguoiMua> DiaChiNguoiMua => Set<DiaChiNguoiMua>();
    public DbSet<GioHang> GioHang => Set<GioHang>();
    public DbSet<ChiTietGioHang> ChiTietGioHang => Set<ChiTietGioHang>();
    public DbSet<NhomDonHang> NhomDonHang => Set<NhomDonHang>();
    public DbSet<DonHang> DonHang => Set<DonHang>();
    public DbSet<ChiTietDonHang> ChiTietDonHang => Set<ChiTietDonHang>();
    public DbSet<LichSuDonHang> LichSuDonHang => Set<LichSuDonHang>();
    public DbSet<DonViVanChuyen> DonViVanChuyen => Set<DonViVanChuyen>();
    public DbSet<DonGiaoTanNoi> DonGiaoTanNoi => Set<DonGiaoTanNoi>();
    public DbSet<NguoiGiaoHang> NguoiGiaoHang => Set<NguoiGiaoHang>();
    public DbSet<LanGiaoHang> LanGiaoHang => Set<LanGiaoHang>();
    public DbSet<BangChungGiaoHang> BangChungGiaoHang => Set<BangChungGiaoHang>();
    public DbSet<HopThuDiVanChuyen> HopThuDiVanChuyen => Set<HopThuDiVanChuyen>();
    public DbSet<LichSuVanChuyen> LichSuVanChuyen => Set<LichSuVanChuyen>();
    public DbSet<DonTuDenCuaHang> DonTuDenCuaHang => Set<DonTuDenCuaHang>();
    public DbSet<GiaoDichThanhToan> GiaoDichThanhToan => Set<GiaoDichThanhToan>();
    public DbSet<DanhGiaSanPham> DanhGiaSanPham => Set<DanhGiaSanPham>();
    public DbSet<HinhAnhDanhGia> HinhAnhDanhGia => Set<HinhAnhDanhGia>();
    public DbSet<KhieuNai> KhieuNai => Set<KhieuNai>();
    public DbSet<HinhAnhKhieuNai> HinhAnhKhieuNai => Set<HinhAnhKhieuNai>();
    public DbSet<LichSuKhieuNai> LichSuKhieuNai => Set<LichSuKhieuNai>();
    public DbSet<HoanTien> HoanTien => Set<HoanTien>();
    public DbSet<ThongTinNganHangHoanTien> ThongTinNganHangHoanTien => Set<ThongTinNganHangHoanTien>();
    public DbSet<NhatKyTruyCapNganHang> NhatKyTruyCapNganHang => Set<NhatKyTruyCapNganHang>();
    public DbSet<CanhBaoHanSuDung> CanhBaoHanSuDung => Set<CanhBaoHanSuDung>();
    public DbSet<XuLyHangHetHan> XuLyHangHetHan => Set<XuLyHangHetHan>();
    public DbSet<CuocTroChuyen> CuocTroChuyen => Set<CuocTroChuyen>();
    public DbSet<TinNhan> TinNhan => Set<TinNhan>();
    public DbSet<ThongBao> ThongBao => Set<ThongBao>();
    public DbSet<KhungGioNhanHang> KhungGioNhanHang => Set<KhungGioNhanHang>();
    public DbSet<DatChoKhungGio> DatChoKhungGio => Set<DatChoKhungGio>();
    public DbSet<ViCuaHang> ViCuaHang => Set<ViCuaHang>();
    public DbSet<SoCaiVi> SoCaiVi => Set<SoCaiVi>();
    public DbSet<SoCaiSan> SoCaiSan => Set<SoCaiSan>();
    public DbSet<ViNguoiMua> ViNguoiMua => Set<ViNguoiMua>();
    public DbSet<SoCaiViNguoiMua> SoCaiViNguoiMua => Set<SoCaiViNguoiMua>();
    public DbSet<RutTien> RutTien => Set<RutTien>();
    public DbSet<ViPham> ViPham => Set<ViPham>();
    public DbSet<KhuyenMai> KhuyenMai => Set<KhuyenMai>();
    public DbSet<SuDungKhuyenMai> SuDungKhuyenMai => Set<SuDungKhuyenMai>();
    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<NhanVien>().Property(x => x.TrangThai).HasDefaultValue("ACTIVE");
        b.Entity<NguoiMua>().Property(x => x.TrangThai).HasDefaultValue("ACTIVE");
        b.Entity<NguoiBan>().Property(x => x.TrangThaiTaiKhoan).HasDefaultValue("ACTIVE");
        b.Entity<NguoiBan>().Property(x => x.TrangThaiXetDuyet).HasDefaultValue("PENDING");
        b.Entity<CuaHang>().Property(x => x.TrangThaiHoatDong).HasDefaultValue("INACTIVE");
        b.Entity<CuaHang>().Property(x => x.TrangThaiXetDuyet).HasDefaultValue("PENDING");
        b.Entity<SanPham>().Property(x => x.TrangThai).HasDefaultValue("DRAFT");
        b.Entity<LoSanPham>().Property(x => x.MucDoCanHan).HasDefaultValue("NORMAL");
        b.Entity<LoSanPham>().Property(x => x.TrangThai).HasDefaultValue("ACTIVE");
        b.Entity<LichSuGia>().Property(x => x.NguoiThucHienLoai).HasDefaultValue("SYSTEM");
        b.Entity<DiaChiNguoiMua>().Property(x => x.TrangThai).HasDefaultValue("ACTIVE");
        b.Entity<NhomDonHang>().Property(x => x.TrangThaiThanhToan).HasDefaultValue("UNPAID");
        b.Entity<DonHang>().Property(x => x.TrangThaiDonHang).HasDefaultValue("PENDING_PAYMENT");
        b.Entity<DonHang>().Property(x => x.TrangThaiThanhToan).HasDefaultValue("UNPAID");
        b.Entity<DonViVanChuyen>().Property(x => x.TrangThai).HasDefaultValue("ACTIVE");
        b.Entity<DonGiaoTanNoi>().Property(x => x.TrangThaiVanChuyen).HasDefaultValue("WAITING_ASSIGNMENT");
        b.Entity<GiaoDichThanhToan>().Property(x => x.TrangThai).HasDefaultValue("PENDING");
        b.Entity<GiaoDichThanhToan>().HasIndex(x => x.KhoiTaoDen).HasDatabaseName("IX_GDTT_KhoiTao").HasFilter("[TrangThai] = 'PENDING' AND [PayUrl] IS NULL AND [KhoiTaoDen] IS NOT NULL");
        b.Entity<DanhGiaSanPham>().Property(x => x.TrangThai).HasDefaultValue("VISIBLE");
        b.Entity<KhieuNai>().Property(x => x.TrangThai).HasDefaultValue("SUBMITTED");
        b.Entity<HoanTien>().Property(x => x.TrangThai).HasDefaultValue("PENDING");
        b.Entity<HoanTien>().Property(x => x.HinhThucHoan).HasDefaultValue("BANK");
        b.Entity<XuLyHangHetHan>().Property(x => x.HinhThucXuLy).HasDefaultValue("PENDING");
        b.Entity<CuocTroChuyen>().HasIndex(x => new { x.MaNguoiMua, x.MaCuaHang }).IsUnique();
        b.Entity<RutTien>().Property(x => x.TrangThai).HasDefaultValue("CHO_DUYET");
        // One booking per (order, ledger type) — guards against a status
        // transition somehow re-running and double-crediting/debiting a wallet.
        b.Entity<SoCaiVi>().HasIndex(x => new { x.MaDonHang, x.LoaiBut }).IsUnique().HasFilter("[MaDonHang] IS NOT NULL");
        b.Entity<NguoiGiaoHang>().HasIndex(x => x.TaiKhoan).IsUnique().HasDatabaseName("UX_NGH_TaiKhoan");
        b.Entity<NguoiGiaoHang>().Property(x => x.TrangThaiTaiKhoan).HasDefaultValue("ACTIVE");
        b.Entity<NguoiGiaoHang>().Property(x => x.TrangThaiLamViec).HasDefaultValue("OFFLINE");
        b.Entity<LanGiaoHang>().Property(x => x.KetQua).HasDefaultValue("IN_PROGRESS");
        b.Entity<LanGiaoHang>().HasIndex(x => new { x.MaDonHang, x.SoLan }).IsUnique().HasDatabaseName("UX_LGH_DonLan");
        b.Entity<LanGiaoHang>().HasIndex(x => x.MaDonHang).IsUnique().HasFilter("[KetQua] = 'IN_PROGRESS'").HasDatabaseName("UX_LGH_MotLanDangGiao");
        b.Entity<BangChungGiaoHang>().Property(x => x.LoaiBangChung).HasDefaultValue("PHOTO");
        b.Entity<BangChungGiaoHang>().HasIndex(x => new { x.MaLanGiao, x.Sha256 }).IsUnique().HasDatabaseName("UX_BCGH_LanSha");
        b.Entity<LichSuVanChuyen>().HasIndex(x => x.MaSuKien).IsUnique().HasFilter("[MaSuKien] IS NOT NULL").HasDatabaseName("UX_LSVC_MaSuKien");
        b.Entity<HopThuDiVanChuyen>().Property(x => x.TrangThai).HasDefaultValue("PENDING");
        b.Entity<HopThuDiVanChuyen>().HasIndex(x => new { x.Loai, x.MaDonHang }).IsUnique().HasDatabaseName("UX_HTD_LoaiDon");
        b.Entity<SoCaiSan>().HasIndex(x => new { x.MaDonHang, x.LoaiBut }).IsUnique().HasFilter("[MaDonHang] IS NOT NULL");
        // A refund is booked once per line type in each ledger, so a replayed success cannot double-book it.
        b.Entity<SoCaiSan>().HasIndex(x => new { x.MaHoanTien, x.LoaiBut }).IsUnique().HasFilter("[MaHoanTien] IS NOT NULL").HasDatabaseName("UX_SoCaiSan_HoanTien_LoaiBut");
        b.Entity<SoCaiVi>().HasIndex(x => new { x.MaHoanTien, x.LoaiBut }).IsUnique().HasFilter("[MaHoanTien] IS NOT NULL").HasDatabaseName("UX_SoCaiVi_HoanTien_LoaiBut");
        // A refund credits a buyer wallet once and a checkout debits it once: a replayed request cannot book a second time.
        b.Entity<SoCaiViNguoiMua>().HasIndex(x => new { x.MaHoanTien, x.LoaiBut }).IsUnique().HasFilter("[MaHoanTien] IS NOT NULL").HasDatabaseName("UX_SoCaiViNguoiMua_HoanTien");
        b.Entity<SoCaiViNguoiMua>().HasIndex(x => new { x.MaNhomDonHang, x.LoaiBut }).IsUnique().HasFilter("[MaNhomDonHang] IS NOT NULL").HasDatabaseName("UX_SoCaiViNguoiMua_NhomDonHang");
        // One usage row per (order, voucher): an order may carry one shop code and one platform code.
        b.Entity<SuDungKhuyenMai>().HasIndex(x => new { x.MaDonHang, x.MaKhuyenMai }).IsUnique();
    }
}

