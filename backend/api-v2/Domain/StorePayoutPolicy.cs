using Microsoft.EntityFrameworkCore;

namespace StillGood.Api.V2.Domain;

public static class StorePayoutPolicy
{
    // INACTIVE alone also means an unapproved application. An explicit unlock sets ACTIVE
    // and clears KhoaDen, even when the historical violation level remains >= 3.
    public static bool IsFrozen(CuaHang store) => store.TrangThaiHoatDong == "INACTIVE" &&
        (store.MucViPham >= 3 || store.KhoaDen != null);

    public const string BlockedMessage = "Cửa hàng đang bị áp dụng chế tài khóa. Tiền chưa chi trả được giữ nguyên; chưa thể rút hoặc xác nhận chi trả cho đến khi cửa hàng được mở khóa.";

    public static void RequirePayoutAllowed(CuaHang store)
    {
        if (IsFrozen(store)) throw new ApiException(409, BlockedMessage, "STORE_PAYOUT_FROZEN");
    }

    // All financial decisions lock this row BEFORE orders, withdrawals or balances.
    // A store status UPDATE needs an incompatible X lock: whichever transaction wins
    // this lock commits first, and the next operation must read the committed status.
    public static async Task<CuaHang> Lock(V2DbContext db, int storeId, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction == null) throw new InvalidOperationException("Store payout lock requires a transaction.");
        return await db.CuaHang.FromSqlInterpolated($"SELECT * FROM dbo.CuaHang WITH (UPDLOCK, HOLDLOCK) WHERE MaCuaHang={storeId}")
            .AsNoTracking().SingleOrDefaultAsync(ct) ?? throw new ApiException(404, "Không tìm thấy cửa hàng.");
    }

    public static CuaHang Track(V2DbContext db, CuaHang snapshot)
    {
        var existing = db.CuaHang.Local.FirstOrDefault(s => s.MaCuaHang == snapshot.MaCuaHang);
        if (existing == null) { db.Attach(snapshot); return snapshot; }
        db.Entry(existing).CurrentValues.SetValues(snapshot);
        db.Entry(existing).OriginalValues.SetValues(snapshot);
        return existing;
    }
}
