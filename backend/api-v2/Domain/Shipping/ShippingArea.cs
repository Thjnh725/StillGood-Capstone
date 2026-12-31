using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
namespace StillGood.Api.V2.Domain.Shipping;

public static class ShippingArea
{
    // Province names from the frontend province catalog; legacy names compare as stored.
    private static readonly Dictionary<string, string> Provinces = new()
    {
        ["angiang"] = "32",
        ["bacgiang"] = "legacy:bacgiang",
        ["backan"] = "legacy:backan",
        ["baclieu"] = "legacy:baclieu",
        ["bacninh"] = "02",
        ["bariavungtau"] = "legacy:bariavungtau",
        ["bentre"] = "legacy:bentre",
        ["binhdinh"] = "legacy:binhdinh",
        ["binhduong"] = "legacy:binhduong",
        ["binhphuoc"] = "legacy:binhphuoc",
        ["camau"] = "34",
        ["cantho"] = "33",
        ["canthocity"] = "33",
        ["caobang"] = "07",
        ["daklak"] = "25",
        ["daknong"] = "legacy:daknong",
        ["danang"] = "21",
        ["danangcity"] = "21",
        ["dienbien"] = "13",
        ["dongnai"] = "28",
        ["dongthap"] = "31",
        ["gialai"] = "24",
        ["hagiang"] = "legacy:hagiang",
        ["haiduong"] = "legacy:haiduong",
        ["haiphong"] = "04",
        ["haiphongcity"] = "04",
        ["hanam"] = "legacy:hanam",
        ["hanoi"] = "01",
        ["hanoicity"] = "01",
        ["hatinh"] = "18",
        ["haugiang"] = "legacy:haugiang",
        ["hcm"] = "29",
        ["hoabinh"] = "legacy:hoabinh",
        ["hochiminh"] = "29",
        ["hochiminhcity"] = "29",
        ["hue"] = "20",
        ["huecity"] = "20",
        ["hungyen"] = "05",
        ["khanhhoa"] = "23",
        ["kiengiang"] = "legacy:kiengiang",
        ["kontum"] = "legacy:kontum",
        ["laichau"] = "14",
        ["lamdong"] = "26",
        ["langson"] = "11",
        ["laocai"] = "09",
        ["longan"] = "legacy:longan",
        ["namdinh"] = "legacy:namdinh",
        ["nghean"] = "17",
        ["ninhbinh"] = "06",
        ["ninhthuan"] = "legacy:ninhthuan",
        ["phutho"] = "12",
        ["phuyen"] = "legacy:phuyen",
        ["quangbinh"] = "legacy:quangbinh",
        ["quangnam"] = "legacy:quangnam",
        ["quangngai"] = "22",
        ["quangninh"] = "03",
        ["quangtri"] = "19",
        ["saigon"] = "29",
        ["soctrang"] = "legacy:soctrang",
        ["sonla"] = "15",
        ["tayninh"] = "27",
        ["thaibinh"] = "legacy:thaibinh",
        ["thainguyen"] = "10",
        ["thanhhoa"] = "16",
        ["tiengiang"] = "legacy:tiengiang",
        ["travinh"] = "legacy:travinh",
        ["tuyenquang"] = "08",
        ["vinhlong"] = "30",
        ["vinhphuc"] = "legacy:vinhphuc",
        ["yenbai"] = "legacy:yenbai",
    };
    public static string? Province(string? address)
    {
        if (string.IsNullOrWhiteSpace(address)) return null;
        var parts = address.Split(',').Select(Normalize).Where(p => p.Length > 0 && p != "vietnam" && p != "vn").ToArray();
        return parts.Length > 0 && Provinces.TryGetValue(parts[^1], out var province) ? province : null;
    }
    public static bool CanExpress(string? storeAddress, string? buyerAddress)
    {
        var province = Province(storeAddress);
        return province != null && province == Province(buyerAddress);
    }
    private static string Normalize(string text)
    {
        var value = new string(text.ToLowerInvariant().Replace('\u0111', 'd').Normalize(NormalizationForm.FormD)
            .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark).ToArray());
        value = Regex.Replace(value, "[^a-z0-9]", "");
        return Regex.Replace(value, "^(thanhpho|tinh|tp)", "");
    }
}
