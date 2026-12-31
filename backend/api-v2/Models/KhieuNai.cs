using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("KhieuNai", Schema = "dbo")]
public sealed class KhieuNai
{
    [Key]
    public int MaKhieuNai
    {
        get; set;
    }
    public int MaChiTietDonHang
    {
        get; set;
    }
    public int MaNguoiMua
    {
        get; set;
    }
    public int? MaNhanVienPhuTrach
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string LoaiKhieuNai { get; set; } = "";
    [MaxLength(150)]
    [Required]
    public string TieuDe { get; set; } = "";
    [MaxLength(2000)]
    [Required]
    public string NoiDung { get; set; } = "";
    [MaxLength(30)]
    [Required]
    public string TrangThai { get; set; } = "";
    [MaxLength(30)]
    public string? PhuongAnXuLy
    {
        get; set;
    }
    [MaxLength(500)]
    public string? LyDoTuChoi
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime NgayTao { get; set; } = DateTime.UtcNow;
    [Column(TypeName = "datetime2(0)")]
    public DateTime? NgayTiepNhan
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? NgayHoanTat
    {
        get; set;
    }
    // Hạn tiếp nhận của quản trị viên (SLA, chỉ để cảnh báo quá hạn).
    [Column(TypeName = "datetime2(0)")]
    public DateTime? HanTiepNhan
    {
        get; set;
    }
    // Hạn người mua bổ sung bằng chứng; quá hạn thì hệ thống tự đóng.
    [Column(TypeName = "datetime2(0)")]
    public DateTime? HanBoSungBangChung
    {
        get; set;
    }
    // Hạn người bán phản hồi; quá hạn thì quản trị viên được quyết định.
    [Column(TypeName = "datetime2(0)")]
    public DateTime? HanPhanHoiNguoiBan
    {
        get; set;
    }
    // Hạn người bán kháng nghị sau khi khiếu nại được chấp nhận.
    [Column(TypeName = "datetime2(0)")]
    public DateTime? HanKhangNghi
    {
        get; set;
    }
    public bool DaKhangNghi
    {
        get; set;
    }
    // AGREE hoặc DISAGREE: quan điểm người bán khi được hỏi ý kiến; NguoiBanDeNghi là cách xử lý họ đề nghị khi đồng ý.
    [MaxLength(10)]
    public string? NguoiBanQuanDiem
    {
        get; set;
    }
    [MaxLength(30)]
    public string? NguoiBanDeNghi
    {
        get; set;
    }
    // Người bán đồng ý kết quả nên không cần chờ hết hạn kháng nghị.
    [Column(TypeName = "datetime2(0)")]
    public DateTime? NguoiBanChapNhanLuc
    {
        get; set;
    }
    // Người đưa ra quyết định chấp nhận/từ chối gần nhất (khác MaNhanVienPhuTrach, vốn đổi theo từng thao tác).
    public int? MaNhanVienQuyetDinh
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? DoiHangGiaoLuc
    {
        get; set;
    }
    [MaxLength(100)]
    public string? DoiHangMaVanDon
    {
        get; set;
    }
    [MaxLength(500)]
    public string? DoiHangGhiChu
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? DoiHangNhanLuc
    {
        get; set;
    }
    // 1 = exchange/refund request between buyer and seller; 2 = complaint decided by an admin. Rows from before the
    // two-tier flow are 2 and keep the old behaviour (fee, points and history untouched).
    public byte Tang { get; set; } = 2;
    // What the buyer asked for: REPLACE or FULL_REFUND (NULL on older complaints).
    [MaxLength(30)]
    public string? PhuongAnMongMuon
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? LenTangLuc
    {
        get; set;
    }
    // SELLER_DISAGREE, SELLER_TIMEOUT, REPLACEMENT_OVERDUE or REPLACEMENT_NOT_DELIVERED.
    [MaxLength(30)]
    public string? LenTangLyDo
    {
        get; set;
    }
    // WITHDRAWN when the buyer took the request back (a limited re-filing is then allowed).
    [MaxLength(30)]
    public string? LyDoDong
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? HanGiaoHangDoi
    {
        get; set;
    }
    // SHIP or HAND. The system has no carrier tracking for replacement goods; the tracking code is free text.
    [MaxLength(10)]
    public string? DoiHangHinhThuc
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? DoiHangChuaNhanLuc
    {
        get; set;
    }
    [MaxLength(500)]
    public string? DoiHangChuaNhanGhiChu
    {
        get; set;
    }
    // Set once by the worker when the buyer did not answer in time: the replacement then needs an admin to verify it.
    [Column(TypeName = "datetime2(0)")]
    public DateTime? DoiHangQuaHanLuc
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? DoiHangXacMinhLuc
    {
        get; set;
    }
    [MaxLength(500)]
    public string? DoiHangXacMinhGhiChu
    {
        get; set;
    }
    [MaxLength(500)]
    public string? DoiHangXacMinhUrl
    {
        get; set;
    }
    public int? MaNhanVienXacMinh
    {
        get; set;
    }
    // SELLER (against an acceptance) or BUYER (against a rejection): decides what accepting/rejecting an APPEALED complaint means.
    [MaxLength(10)]
    public string? KhangNghiBoi
    {
        get; set;
    }
    public bool NguoiMuaKhangNghi
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? HanXemXetLaiNguoiMua
    {
        get; set;
    }
    // A report of a special problem (hidden defect, wrong expiry, food safety, expired at delivery, legal). Always decided by an admin.
    public bool LaNgoaiLe { get; set; }
    [MaxLength(30)]
    public string? LyDoNgoaiLe
    {
        get; set;
    }
    // Set on the one follow-up request about a replacement: the request that was replaced.
    public int? MaKhieuNaiGoc
    {
        get; set;
    }
    // What the filing window was based on when the request was filed (audit only; ComplaintPolicy holds the rule).
    [MaxLength(20)]
    public string? NhomHanSuDung
    {
        get; set;
    }
    public int? SoNgayConHan
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianNhanHang
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? HanGuiKhieuNai
    {
        get; set;
    }
    // Expiry date and lot code of the replacement goods that were actually handed over.
    [Column(TypeName = "datetime2(0)")]
    public DateTime? DoiHangHanSuDung
    {
        get; set;
    }
    [MaxLength(50)]
    public string? DoiHangMaLo
    {
        get; set;
    }
    [Timestamp, JsonIgnore]
    public byte[] RowVersion { get; set; } = [];

    // The seller agreed to a replacement but cannot supply one (OUT_OF_STOCK, NO_SUITABLE_LOT or OTHER). The buyer then picks a
    // refund into the wallet, or an admin decides; ChuyenHoanTienLuc is when the request was switched to a refund.
    [Column(TypeName = "datetime2(0)")]
    public DateTime? DoiHangKhongCoLuc { get; set; }
    [MaxLength(20)]
    public string? DoiHangKhongCoLyDo { get; set; }
    [MaxLength(500)]
    public string? DoiHangKhongCoGhiChu { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ChuyenHoanTienLuc { get; set; }

    // Goods that come back with a refund or replacement: AWAITING_INSPECTION until the store or staff decide RESELLABLE or
    // NOT_RESELLABLE. Only RESELLABLE puts them back into stock, once (HangTraDaCongKho).
    [MaxLength(20)]
    public string? HangTraTrangThai { get; set; }
    public int? HangTraSoLuong { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? HangTraKiemTraLuc { get; set; }
    [MaxLength(10)]
    public string? HangTraKiemTraBoiLoai { get; set; }
    public int? HangTraKiemTraBoiId { get; set; }
    [MaxLength(500)]
    public string? HangTraGhiChu { get; set; }
    public bool HangTraDaCongKho { get; set; }
}
