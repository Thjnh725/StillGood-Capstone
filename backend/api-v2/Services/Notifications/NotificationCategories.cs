using System.Linq.Expressions;
using StillGood.Api.V2.Models;
namespace StillGood.Api.V2.Services.Notifications;

public sealed class CategorizedNotification
{
    public ThongBao Notification { get; set; } = null!;
    public string Category { get; set; } = "system";
}

public static class NotificationCategories
{
    public static readonly string[] Keys = ["orders", "shipping", "reviews", "finance", "complaints", "promotions", "system", "expiry"];

    // One SQL-translatable classification for counts, history and group read actions.
    public static readonly Expression<Func<ThongBao, CategorizedNotification>> Projection = n => new CategorizedNotification
    {
        Notification = n,
        Category = n.Loai == "DON_HET_HAN_CAN_XU_LY" || n.Loai.StartsWith("HAN_SU_DUNG_") || n.Loai.StartsWith("LO_SAP_HET_HAN") ? "expiry"
            : n.Loai.StartsWith("KHIEU_NAI") || n.Loai.StartsWith("HOAN_TIEN") || n.Loai == "YEU_CAU_DOI_HOAN_MOI" || n.Loai == "YEU_CAU_NGUOI_BAN_DONG_Y" || n.Loai == "YEU_CAU_LEN_KHIEU_NAI" ? "complaints"
            : n.Loai.StartsWith("DANH_GIA") ? "reviews"
            : n.Loai.StartsWith("RUT_TIEN") || n.Loai.StartsWith("DOANH_THU") || n.Loai.StartsWith("SO_DU") || n.Loai.StartsWith("VI_") ? "finance"
            : n.Loai.StartsWith("KHUYEN_MAI") || n.Loai.StartsWith("VOUCHER") ? "promotions"
            : n.Loai.StartsWith("SHIPPER_") || n.Loai.StartsWith("VAN_CHUYEN_") || n.Loai == "DON_DANG_GIAO" || n.Loai == "DON_SAP_GIAO"
                || n.Loai == "DON_GIAO_THANH_CONG" || n.Loai == "DON_GIAO_THAT_BAI" || n.Loai == "DON_DA_GIAO_CHO_KHACH"
                || n.Loai == "DON_GIAO_LAI" || n.Loai == "DON_DANG_HOAN" || n.Loai == "HANG_HOAN_DEN_SHOP" || n.Loai == "DON_DA_HOAN_VE" ? "shipping"
            : n.Loai.StartsWith("DON_") || n.Loai == "NHAC_NHAN_HANG" ? "orders"
            : "system"
    };
}
