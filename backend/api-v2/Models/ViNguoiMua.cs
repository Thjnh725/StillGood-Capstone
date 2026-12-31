using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

// Ví StillGood của người mua. SoDu là số dư đã cộng dồn; luôn bằng tổng SoCaiViNguoiMua của người đó và
// không bao giờ âm (cả ứng dụng lẫn CK_ViNguoiMua_SoDu đều chặn). Chỉ nhận tiền hoàn của sàn và trả tiền đơn hàng:
// chưa có nạp / rút / liên kết ngân hàng.
[Table("ViNguoiMua", Schema = "dbo")]
public sealed class ViNguoiMua
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.None)]
    public int MaNguoiMua { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoDu { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime CapNhatLuc { get; set; } = DateTime.UtcNow;
}
