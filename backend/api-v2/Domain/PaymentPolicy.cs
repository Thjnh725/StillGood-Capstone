namespace StillGood.Api.V2.Domain;

public sealed record PaymentPolicyResult(string[] ChoPhep, string? LyDo);

// Threshold documented in api-v2/DELIVERY_WORKFLOW.md §2 (mức B, chốt 2026-10-12):
// mọi đơn có lô cận hạn dưới 7 ngày phải thanh toán trước qua MoMo, áp dụng cho
// cả giao tận nơi lẫn nhận tại cửa hàng — không còn ngoại lệ COD cho giao tận nơi.
// Ví StillGood cũng là thanh toán trước (tiền trừ ngay lúc đặt hàng) nên được phép ở mọi nơi MoMo được phép.
public static class PaymentPolicy
{
    private const int CanHanNgay = 7;

    public static PaymentPolicyResult Allowed(IEnumerable<(DateTime HanSuDung, bool LaGiaiCuuTrongNgay)> lots, DateTime now)
    {
        var list = lots.ToList();
        if (list.Count == 0)
            return new(["MOMO", "WALLET", "CASH"], null);

        if (list.Any(x => x.LaGiaiCuuTrongNgay))
            return new(["MOMO", "WALLET"], "Đơn có sản phẩm đang giải cứu trong ngày, chỉ hỗ trợ thanh toán online để tránh bùng đơn.");

        var canHan = list.Any(x => (x.HanSuDung - now).TotalDays < CanHanNgay);
        if (canHan)
            return new(["MOMO", "WALLET"], $"Đơn có sản phẩm cận hạn sử dụng (dưới {CanHanNgay} ngày), yêu cầu thanh toán trước (MoMo hoặc Ví StillGood), không nhận tiền mặt khi nhận hàng.");

        return new(["MOMO", "WALLET", "CASH"], null);
    }
}
