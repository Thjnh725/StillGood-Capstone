using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
namespace StillGood.Api.V2.Models;

// A delivery person with an identity of their own. Belongs to one carrier (DonViVanChuyen).
[Table("NguoiGiaoHang", Schema = "dbo")]
public sealed class NguoiGiaoHang
{
    [Key]
    public int MaShipper { get; set; }
    public int MaDVVC { get; set; }
    [MaxLength(100), Required]
    public string HoTen { get; set; } = "";
    [MaxLength(15), Required]
    public string SDT { get; set; } = "";
    [MaxLength(50), Required]
    public string TaiKhoan { get; set; } = "";
    [MaxLength(100), Required, JsonIgnore]
    public string MatKhauHash { get; set; } = "";
    // ACTIVE | DISABLED — the account itself
    [MaxLength(20), Required]
    public string TrangThaiTaiKhoan { get; set; } = "ACTIVE";
    // AVAILABLE | BUSY | OFFLINE — whether the person is working right now
    [MaxLength(20), Required]
    public string TrangThaiLamViec { get; set; } = "OFFLINE";
    // May assign shippers and act for the carrier (dispatcher).
    public bool LaDieuPhoi { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    [Timestamp, JsonIgnore]
    public byte[] RowVersion { get; set; } = [];
}
