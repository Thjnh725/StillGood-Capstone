using System.Reflection;
using StillGood.Api.V2.DTOs.Vouchers;
using StillGood.Api.V2.Services.Implementations;

internal static class VoucherValidationTests
{
    public static void Run()
    {
        var validate = typeof(VoucherService).GetMethod("ValidateRequest", BindingFlags.NonPublic | BindingFlags.Static)!;
        var valid = new VoucherRequest("SALE10", "Test", null, "PHAN_TRAM", 10m, 50000m, 100000m, 100, 1, DateTime.UtcNow, DateTime.UtcNow.AddDays(2));
        validate.Invoke(null, [valid]);
        validate.Invoke(null, [valid with { GiaTri = 5.55m }]);
        validate.Invoke(null, [valid with { HieuLucDen = valid.HieuLucTu }]);
        validate.Invoke(null, [valid with { DonToiThieu = 0 }]);
        foreach (var request in new[] {
            valid with { GiaTri = 100.01m }, valid with { GiaTri = 5.555m },
            valid with { DonToiThieu = -1 }, valid with { DonToiThieu = 100000001m },
            valid with { DonToiThieu = 1.5m }, valid with { MoiNguoiToiDa = 101 },
            valid with { HieuLucDen = valid.HieuLucTu.AddMinutes(-1) },
            valid with { LoaiGiam = "SO_TIEN", GiaTri = 100001m }
        }) {
            var rejected = false;
            try { validate.Invoke(null, [request]); }
            catch (TargetInvocationException e) when (e.InnerException?.GetType().Name == "ApiException") { rejected = true; }
            if (!rejected) throw new Exception("Invalid voucher passed server validation.");
        }
        Console.WriteLine("Voucher validation: 4 valid and 8 invalid cases passed.");
    }
}
