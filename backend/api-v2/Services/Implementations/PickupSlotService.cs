using System.Globalization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Implementations;

// Pickup slots are defined and shown in Vietnam time (UTC+7, no daylight saving)
// and converted to UTC when stored on the pickup record.
public sealed class PickupSlotService(V2DbContext db) : IPickupSlotService
{
    private static readonly TimeSpan VnOffset = TimeSpan.FromHours(7);

    public static DateOnly TodayVn() => DateOnly.FromDateTime(DateTime.UtcNow + VnOffset);

    public static int WeekdayVn(DateOnly ngay) => (int)ngay.DayOfWeek + 1;

    public static DateTime SlotStartUtc(DateOnly ngay, TimeOnly gioBatDau) =>
        DateTime.SpecifyKind(ngay.ToDateTime(gioBatDau) - VnOffset, DateTimeKind.Utc);

    public async Task<object> Available(int maCuaHang, DateOnly ngay, CancellationToken ct)
    {
        var today = TodayVn();
        Require(ngay >= today && ngay <= today.AddDays(1), "Chỉ được chọn ngày nhận hàng hôm nay hoặc ngày mai.");
        var thu = WeekdayVn(ngay);
        var slots = await db.KhungGioNhanHang.AsNoTracking()
            .Where(x => x.MaCuaHang == maCuaHang && x.TrangThai == "ACTIVE" &&
                (x.NgayApDung == ngay || (x.NgayApDung == null && x.Thu == thu)))
            .OrderBy(x => x.GioBatDau)
            .ToListAsync(ct);
        var nowVn = TimeOnly.FromDateTime(DateTime.UtcNow + VnOffset);
        var isToday = ngay == today;
        return new
        {
            ngay,
            khungGio = slots
                .Where(s => !isToday || s.GioKetThuc > nowVn)
                .Select(s =>
                {
                    return new
                    {
                        maKhungGio = s.MaKhungGio,
                        gioBatDau = s.GioBatDau.ToString("HH:mm", CultureInfo.InvariantCulture),
                        gioKetThuc = s.GioKetThuc.ToString("HH:mm", CultureInfo.InvariantCulture),
                    };
                }),
        };
    }

    public async Task<object> SellerList(RequestActor actor, CancellationToken ct)
    {
        var rows = await (from k in db.KhungGioNhanHang.AsNoTracking()
                          join s in db.CuaHang.AsNoTracking() on k.MaCuaHang equals s.MaCuaHang
                          where s.MaNguoiBan == actor.Id
                          select k)
            .ToListAsync(ct);
        return rows.OrderBy(x => x.MaCuaHang).ThenBy(x => x.NgayApDung.HasValue).ThenBy(x => x.Thu).ThenBy(x => x.GioBatDau)
            .Select(x => new
            {
                x.MaKhungGio,
                x.MaCuaHang,
                x.Thu,
                x.NgayApDung,
                gioBatDau = x.GioBatDau.ToString("HH:mm", CultureInfo.InvariantCulture),
                gioKetThuc = x.GioKetThuc.ToString("HH:mm", CultureInfo.InvariantCulture),
                x.TrangThai,
            });
    }

    public async Task<object> SellerCreate(RequestActor actor, PickupSlotRequest r, CancellationToken ct)
    {
        await OwnedStore(actor.Id, r.MaCuaHang, ct);
        Require(r.Thu.HasValue != r.NgayApDung.HasValue, "Chọn một thứ trong tuần hoặc một ngày cụ thể (không cả hai, không để trống).");
        if (r.NgayApDung is DateOnly day)
        {
            var today = TodayVn();
            Require(day >= today && day <= today.AddDays(60), "Chỉ mở khung giờ cho ngày cụ thể trong vòng 60 ngày tới.");
        }
        var thu = (byte)(r.NgayApDung is DateOnly d ? WeekdayVn(d) : r.Thu!.Value);
        var start = ParseTime(r.GioBatDau);
        var end = ParseTime(r.GioKetThuc);
        Require(end > start, "Giờ kết thúc phải sau giờ bắt đầu.");
        var overlap = await db.KhungGioNhanHang.AnyAsync(x => x.MaCuaHang == r.MaCuaHang && x.TrangThai == "ACTIVE"
            && x.GioBatDau < end && start < x.GioKetThuc
            && (r.NgayApDung.HasValue ? x.NgayApDung == r.NgayApDung : x.NgayApDung == null && x.Thu == thu), ct);
        Require(!overlap, "Khung giờ này trùng với một khung giờ đang hoạt động.", 409);
        var slot = new KhungGioNhanHang { MaCuaHang = r.MaCuaHang, Thu = thu, NgayApDung = r.NgayApDung, GioBatDau = start, GioKetThuc = end, SucChua = r.SucChua, TrangThai = "ACTIVE" };
        db.KhungGioNhanHang.Add(slot);
        await db.SaveChangesAsync(ct);
        return new { slot.MaKhungGio };
    }

    public async Task<object> SellerUpdate(RequestActor actor, int maKhungGio, PickupSlotUpdateRequest r, CancellationToken ct)
    {
        var slot = await db.KhungGioNhanHang.SingleOrDefaultAsync(x => x.MaKhungGio == maKhungGio, ct) ?? throw new ApiException(404, "Không tìm thấy khung giờ.");
        await OwnedStore(actor.Id, slot.MaCuaHang, ct);
        if (r.GioBatDau is not null || r.GioKetThuc is not null)
        {
            var start = r.GioBatDau is not null ? ParseTime(r.GioBatDau) : slot.GioBatDau;
            var end = r.GioKetThuc is not null ? ParseTime(r.GioKetThuc) : slot.GioKetThuc;
            Require(end > start, "Giờ kết thúc phải sau giờ bắt đầu.");
            var overlap = await db.KhungGioNhanHang.AnyAsync(x => x.MaKhungGio != maKhungGio && x.MaCuaHang == slot.MaCuaHang && x.TrangThai == "ACTIVE"
                && x.GioBatDau < end && start < x.GioKetThuc
                && (slot.NgayApDung.HasValue ? x.NgayApDung == slot.NgayApDung : x.NgayApDung == null && x.Thu == slot.Thu), ct);
            Require(!overlap, "Khung giờ này trùng với một khung giờ đang hoạt động.", 409);
            slot.GioBatDau = start;
            slot.GioKetThuc = end;
        }
        if (r.SucChua is int capacity)
        {
            slot.SucChua = capacity;
        }
        if (r.TrangThai is not null)
            slot.TrangThai = r.TrangThai;
        await db.SaveChangesAsync(ct);
        return new { slot.MaKhungGio, slot.GioBatDau, slot.GioKetThuc, slot.TrangThai };
    }

    // Pickup times are appointments without a capacity limit. Keep these interface
    // methods for existing order flows; historical capacity records stay untouched.
    public Task Reserve(int maKhungGio, DateOnly ngay, CancellationToken ct) => Task.CompletedTask;
    public Task Release(int maKhungGio, DateOnly ngay, CancellationToken ct) => Task.CompletedTask;

    private async Task OwnedStore(int sellerId, int maCuaHang, CancellationToken ct)
    {
        var owned = await db.CuaHang.AnyAsync(x => x.MaCuaHang == maCuaHang && x.MaNguoiBan == sellerId, ct);
        Require(owned, "Cửa hàng không thuộc về bạn.", 403);
    }

    private static TimeOnly ParseTime(string value) =>
        TimeOnly.TryParseExact(value, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var t)
            ? t
            : throw new ApiException(400, "Giờ không hợp lệ.");
}
