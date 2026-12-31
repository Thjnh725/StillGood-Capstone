using System.Reflection;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Services.Implementations;

internal static class ReturnedGoodsPolicyTests
{
    public static void Run()
    {
        var expect = typeof(ComplaintService).GetMethod("ExpectReturnedGoods", BindingFlags.Static | BindingFlags.NonPublic)!;
        foreach (var plan in new[] { "FULL_REFUND", "PARTIAL_REFUND", "REPLACE", "REJECT" })
        {
            var complaint = new KhieuNai { PhuongAnXuLy = plan };
            expect.Invoke(null, new object[] { complaint });
            var expected = plan == "REPLACE" ? "AWAITING_INSPECTION" : null;
            if (complaint.HangTraTrangThai != expected) throw new Exception($"Incorrect return policy for {plan}");
            complaint.HangTraTrangThai = "RESELLABLE";
            expect.Invoke(null, new object[] { complaint });
            if (complaint.HangTraTrangThai != "RESELLABLE") throw new Exception("Inspection history was overwritten");
        }
        Console.WriteLine("PASS refunds do not expect returned goods; replacements do; recorded inspections preserved");
    }
}
