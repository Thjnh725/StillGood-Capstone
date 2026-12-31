using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("DonGiaoTanNoi", Schema = "dbo")]
public sealed class DonGiaoTanNoi
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.None)]
    public int MaDonHang
    {
        get; set;
    }
    public int? MaDVVC
    {
        get; set;
    }
    [MaxLength(100)]
    public string? MaVanDon
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string LoaiDichVu { get; set; } = "";
    [MaxLength(30)]
    [Required]
    public string TrangThaiVanChuyen { get; set; } = "";
    [Column(TypeName = "decimal(18,2)")]
    public decimal PhiVanChuyen
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoTienCOD
    {
        get; set;
    }
    public int? TrongLuongGram
    {
        get; set;
    }
    [Column(TypeName = "decimal(8,2)")]
    public decimal? ChieuDaiCm
    {
        get; set;
    }
    [Column(TypeName = "decimal(8,2)")]
    public decimal? ChieuRongCm
    {
        get; set;
    }
    [Column(TypeName = "decimal(8,2)")]
    public decimal? ChieuCaoCm
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianLayDuKien
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianLayThucTe
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianGiaoDuKien
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianGiaoThucTe
    {
        get; set;
    }
    public int SoLanGiao
    {
        get; set;
    }
    [MaxLength(500)]
    public string? LyDoGiaoThatBai
    {
        get; set;
    }
    // 1 = the original workflow (existing rows, driven by the carrier); 2 = shipper workflow, enforced by
    // ShippingWorkflowService. A shipment keeps the version it was created with.
    public byte PhienBanQuyTrinh { get; set; } = 1;
    public int? MaShipper { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianSanSang { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianGanShipper { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianBatDauGiao { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianHenGiaoLai { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianBatDauHoan { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianHoanVe { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianXacNhanNhanHoan { get; set; }
    public bool DaThuCOD { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal? SoTienDaThu { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianThuCOD { get; set; }
    [Timestamp, JsonIgnore]
    public byte[] RowVersion { get; set; } = [];
}

