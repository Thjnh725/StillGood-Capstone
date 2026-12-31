using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("HoanTien", Schema = "dbo")]
public sealed class HoanTien
{
    [Key]
    public long MaHoanTien
    {
        get; set;
    }
    public long MaGiaoDich
    {
        get; set;
    }
    public int? MaChiTietDonHang
    {
        get; set;
    }
    public int? MaKhieuNai
    {
        get; set;
    }
    [MaxLength(100)]
    [Required]
    public string MaYeuCauHoan { get; set; } = "";
    [MaxLength(100)]
    public string? MaGiaoDichHoanDoiTac
    {
        get; set;
    }
    [MaxLength(500)]
    [Required]
    public string LyDo { get; set; } = "";
    [MaxLength(30)]
    [Required]
    public string TrangThai { get; set; } = "";
    public int? SoLuongHoan
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoTienHoan
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime NgayYeuCau
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? NgayHoanTien
    {
        get; set;
    }
    public int? MaNhanVienTao
    {
        get; set;
    }
    public int? MaNhanVienXacNhan
    {
        get; set;
    }
    // Ảnh chứng từ chuyển tiền; mã giao dịch hoàn nằm ở MaGiaoDichHoanDoiTac.
    [MaxLength(500)]
    public string? ChungTuUrl
    {
        get; set;
    }
    // True for a refund created in the manual-refund flow: it waits for the buyer's bank details before anyone can pay it.
    public bool YeuCauNganHang { get; set; }
    // Where the money goes: WALLET = the buyer's StillGood wallet (credited by the system when the refund succeeds);
    // BANK = the older manual transfer an admin makes outside the website.
    [MaxLength(10)]
    public string HinhThucHoan { get; set; } = "BANK";
    [JsonIgnore]
    public string? RawResponse
    {
        get; set;
    }
    [Timestamp, JsonIgnore]
    public byte[] RowVersion { get; set; } = [];
}

