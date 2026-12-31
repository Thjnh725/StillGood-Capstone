namespace StillGood.Api.V2.Services.Notifications;

public static class NotificationRouting
{
    public const string Buyer = "BUYER";
    public const string Seller = "SELLER";

    public static string? RoleFor(string actorRole) => actorRole switch
    {
        "Buyer" => Buyer,
        "Seller" => Seller,
        _ => null,
    };

    public static string Group(string vaiTro, int maNguoiNhan) => $"{vaiTro}-{maNguoiNhan}";
}
