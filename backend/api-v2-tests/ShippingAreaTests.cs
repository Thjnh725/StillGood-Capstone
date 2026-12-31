using StillGood.Api.V2.Domain.Shipping;

internal static class ShippingAreaTests
{
    public static void Run()
    {
        var cases = new (string?, string?, bool)[] {
            ("12 Nguyen Trai, TP. Hồ Chí Minh", "1 Le Loi, TP.HCM", true),
            ("12 Nguyen Trai, Hà Nội", "1 Le Loi, HA NOI, Việt Nam", true),
            ("12 Nguyen Trai, Hà Nội", "1 Le Loi, TP.HCM", false),
            ("12 Nguyen Trai", "12 Nguyen Trai", false),
            (null, "TP.HCM", false),
            ("Bình Dương", "TP.HCM", false),
        };
        foreach (var (store, buyer, expected) in cases)
            if (ShippingArea.CanExpress(store, buyer) != expected)
                throw new Exception($"Unexpected express eligibility: {store} / {buyer}");
        Console.WriteLine($"PASS {cases.Length} express province eligibility cases");
    }
}
