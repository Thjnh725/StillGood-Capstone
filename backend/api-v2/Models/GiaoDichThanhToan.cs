using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("GiaoDichThanhToan", Schema = "dbo")]
public sealed class GiaoDichThanhToan
{
    [Key]
    public long MaGiaoDich
    {
        get; set;
    }
    public Guid MaNhomDonHang
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string PhuongThuc { get; set; } = "";
    [MaxLength(100)]
    [Required]
    public string MaDonHangDoiTac { get; set; } = "";
    [MaxLength(100)]
    [Required]
    public string MaYeuCau { get; set; } = "";
    [MaxLength(100)]
    public string? MaGiaoDichDoiTac
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoTien
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string TrangThai { get; set; } = "";
    [MaxLength(2000)]
    public string? PayUrl
    {
        get; set;
    }
    [MaxLength(2000)]
    public string? Deeplink
    {
        get; set;
    }
    [MaxLength(2000)]
    public string? QrCodeUrl
    {
        get; set;
    }
    public int? MaKetQua
    {
        get; set;
    }
    [MaxLength(500)]
    public string? ThongDiep
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGianTao
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianHetHan
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianThanhToan
    {
        get; set;
    }
    [JsonIgnore]
    public string? RawResponse
    {
        get; set;
    }
    [JsonIgnore]
    public string? RawCallback
    {
        get; set;
    }
    // Create-initiation lease (MoMo). Not a status: TrangThai stays PENDING while a MoMo Create is being initiated.
    // Logical state = PENDING + PayUrl null + KhoiTaoDen set (in flight until KhoiTaoDen, stale after it).
    [Column(TypeName = "datetime2(0)")]
    public DateTime? KhoiTaoDen { get; set; }
    // Fencing token of the Create that holds the lease; the result of any other Create is discarded.
    public Guid? KhoiTaoToken { get; set; }
    public int SoLanKhoiTao { get; set; }
    // Last time the recovery worker asked MoMo about this payment (query only, never a state change).
    [Column(TypeName = "datetime2(0)")]
    public DateTime? LanDoiSoatCuoi { get; set; }
    [Timestamp, JsonIgnore]
    public byte[] RowVersion { get; set; } = [];
}

