using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

// Outbox: calls to the external carrier are queued in the same transaction as the change that needs them
// and delivered afterwards with retries, so no HTTP call ever runs inside a database transaction.
[Table("HopThuDiVanChuyen", Schema = "dbo")]
public sealed class HopThuDiVanChuyen
{
    [Key]
    public long MaOutbox { get; set; }
    // CARRIER_REGISTER | CARRIER_CANCEL
    [MaxLength(30), Required]
    public string Loai { get; set; } = "";
    public int MaDonHang { get; set; }
    // PENDING | SENT | FAILED
    [MaxLength(20), Required]
    public string TrangThai { get; set; } = "PENDING";
    public int SoLanThu { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime LanThuTiepTheo { get; set; } = DateTime.UtcNow;
    [MaxLength(500)]
    public string? LoiCuoi { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    [Column(TypeName = "datetime2(0)")]
    public DateTime? SentAt { get; set; }
}
