using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class ChatService(V2DbContext db) : IChatService
{
    private const int PageSize = 30;

    private static string SenderType(RequestActor actor) => actor.Role == "Buyer" ? "BUYER" : "SELLER";

    public async Task<CuocTroChuyen> EnsureAccess(RequestActor actor, int conversationId, CancellationToken ct)
    {
        var convo = await db.CuocTroChuyen.SingleOrDefaultAsync(x => x.MaCuocTroChuyen == conversationId, ct)
            ?? throw new ApiException(404, "Không tìm thấy cuộc trò chuyện.");
        if (actor.Role == "Buyer")
            Require(convo.MaNguoiMua == actor.Id, "Không có quyền truy cập cuộc trò chuyện này.", 403);
        else if (actor.Role == "Seller")
            Require(await db.CuaHang.AnyAsync(s => s.MaCuaHang == convo.MaCuaHang && s.MaNguoiBan == actor.Id, ct),
                "Không có quyền truy cập cuộc trò chuyện này.", 403);
        else
            throw new ApiException(403, "Không có quyền truy cập cuộc trò chuyện này.");
        return convo;
    }

    private IQueryable<CuocTroChuyen> Mine(RequestActor actor) => actor.Role == "Buyer"
        ? db.CuocTroChuyen.Where(c => c.MaNguoiMua == actor.Id)
        : db.CuocTroChuyen.Where(c => db.CuaHang.Any(s => s.MaCuaHang == c.MaCuaHang && s.MaNguoiBan == actor.Id));

    // One row shape for the list and for StartOrGet, so the conversation a buyer
    // just opened can be dropped straight into the list on the client.
    private Task<List<ConversationRow>> Rows(IQueryable<CuocTroChuyen> q, string myType, CancellationToken ct) =>
        q.Select(c => new ConversationRow
        {
            MaCuocTroChuyen = c.MaCuocTroChuyen,
            MaCuaHang = c.MaCuaHang,
            MaNguoiMua = c.MaNguoiMua,
            UpdatedAt = c.UpdatedAt,
            StoreName = db.CuaHang.Where(s => s.MaCuaHang == c.MaCuaHang).Select(s => s.TenCuaHang).FirstOrDefault(),
            StoreImage = db.CuaHang.Where(s => s.MaCuaHang == c.MaCuaHang).Select(s => s.HinhAnh).FirstOrDefault(),
            BuyerName = db.NguoiMua.Where(b => b.MaNguoiMua == c.MaNguoiMua).Select(b => b.HoVaTen).FirstOrDefault(),
            LastMessage = db.TinNhan.Where(m => m.MaCuocTroChuyen == c.MaCuocTroChuyen)
                .OrderByDescending(m => m.MaTinNhan).Select(m => m.NoiDung).FirstOrDefault(),
            LastMessageAt = db.TinNhan.Where(m => m.MaCuocTroChuyen == c.MaCuocTroChuyen)
                .OrderByDescending(m => m.MaTinNhan).Select(m => (DateTime?)m.ThoiGian).FirstOrDefault(),
            LastSender = db.TinNhan.Where(m => m.MaCuocTroChuyen == c.MaCuocTroChuyen)
                .OrderByDescending(m => m.MaTinNhan).Select(m => m.NguoiGuiLoai).FirstOrDefault(),
            UnreadCount = db.TinNhan.Count(m => m.MaCuocTroChuyen == c.MaCuocTroChuyen && !m.DaDoc && m.NguoiGuiLoai != myType),
        }).AsNoTracking().ToListAsync(ct);

    public async Task<object> Conversations(RequestActor actor, string? search, CancellationToken ct)
    {
        Require(actor.Role is "Buyer" or "Seller", "Chỉ người mua hoặc người bán mới có hội thoại.", 403);
        // "Nhắn tin" creates the conversation before anyone has typed, so an
        // abandoned one has zero messages — keep those out of the list. The client
        // still gets the empty conversation it just opened from StartOrGet.
        var q = Mine(actor).Where(c => db.TinNhan.Any(m => m.MaCuocTroChuyen == c.MaCuocTroChuyen));
        var term = search?.Trim();
        if (!string.IsNullOrEmpty(term))
            q = actor.Role == "Buyer"
                ? q.Where(c => db.CuaHang.Any(s => s.MaCuaHang == c.MaCuaHang && s.TenCuaHang.Contains(term)))
                : q.Where(c => db.NguoiMua.Any(b => b.MaNguoiMua == c.MaNguoiMua && b.HoVaTen.Contains(term)));
        var rows = await Rows(q, SenderType(actor), ct);
        return rows.OrderByDescending(r => r.LastMessageAt ?? r.UpdatedAt).ToList();
    }

    public async Task<object> StartOrGet(RequestActor actor, int storeId, CancellationToken ct)
    {
        Require(await db.CuaHang.AnyAsync(s => s.MaCuaHang == storeId && s.TrangThaiXetDuyet == "APPROVED" && s.TrangThaiHoatDong == "ACTIVE", ct),
            "Cửa hàng không khả dụng.", 404);
        var id = await FindConversation(actor.Id, storeId, ct);
        if (id == null)
        {
            var convo = new CuocTroChuyen { MaNguoiMua = actor.Id, MaCuaHang = storeId };
            db.CuocTroChuyen.Add(convo);
            try
            {
                await db.SaveChangesAsync(ct);
                id = convo.MaCuocTroChuyen;
            }
            catch (DbUpdateException)
            {
                // Two "Nhắn tin" requests raced: UQ_CuocTroChuyen_Buyer_Store kept one row, reuse it.
                db.Entry(convo).State = EntityState.Detached;
                id = await FindConversation(actor.Id, storeId, ct)
                    ?? throw new ApiException(409, "Không mở được cuộc trò chuyện, vui lòng thử lại.");
            }
        }
        var rows = await Rows(db.CuocTroChuyen.Where(c => c.MaCuocTroChuyen == id), SenderType(actor), ct);
        return rows[0];
    }

    private Task<int?> FindConversation(int buyerId, int storeId, CancellationToken ct) =>
        db.CuocTroChuyen.Where(c => c.MaNguoiMua == buyerId && c.MaCuaHang == storeId)
            .Select(c => (int?)c.MaCuocTroChuyen).SingleOrDefaultAsync(ct);

    public async Task<object> Messages(RequestActor actor, int conversationId, int? before, CancellationToken ct)
    {
        var convo = await EnsureAccess(actor, conversationId, ct);
        if (before == null)
            await MarkReadUnchecked(actor, conversationId, ct);
        var q = db.TinNhan.Where(m => m.MaCuocTroChuyen == conversationId);
        if (before != null)
            q = q.Where(m => m.MaTinNhan < before);
        // Cursor by id (ids grow with time) so "load older" never repeats or skips
        // messages when new ones arrive between requests.
        var messages = await q.OrderByDescending(m => m.MaTinNhan).Take(PageSize + 1).AsNoTracking().ToListAsync(ct);
        var hasMore = messages.Count > PageSize;
        if (hasMore)
            messages.RemoveAt(messages.Count - 1);
        messages.Reverse();
        var storeName = await db.CuaHang.Where(s => s.MaCuaHang == convo.MaCuaHang).Select(s => s.TenCuaHang).FirstOrDefaultAsync(ct);
        var buyerName = await db.NguoiMua.Where(b => b.MaNguoiMua == convo.MaNguoiMua).Select(b => b.HoVaTen).FirstOrDefaultAsync(ct);
        return new { convo.MaCuocTroChuyen, convo.MaCuaHang, convo.MaNguoiMua, storeName, buyerName, hasMore, messages };
    }

    public async Task MarkRead(RequestActor actor, int conversationId, CancellationToken ct)
    {
        await EnsureAccess(actor, conversationId, ct);
        await MarkReadUnchecked(actor, conversationId, ct);
    }

    private Task MarkReadUnchecked(RequestActor actor, int conversationId, CancellationToken ct)
    {
        var myType = SenderType(actor);
        return db.TinNhan.Where(m => m.MaCuocTroChuyen == conversationId && m.NguoiGuiLoai != myType && !m.DaDoc)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.DaDoc, true), ct);
    }

    public async Task<SavedMessage> SaveMessage(RequestActor actor, int conversationId, string content, CancellationToken ct)
    {
        content = (content ?? "").Trim();
        Require(content.Length > 0 && content.Length <= 2000, "Nội dung tin nhắn không hợp lệ.");
        // The sender is taken from the token, never from the client.
        var convo = await EnsureAccess(actor, conversationId, ct);
        var message = new TinNhan
        {
            MaCuocTroChuyen = conversationId,
            NguoiGuiLoai = SenderType(actor),
            NguoiGuiId = actor.Id,
            NoiDung = content,
            ThoiGian = DateTime.UtcNow,
        };
        db.TinNhan.Add(message);
        convo.UpdatedAt = message.ThoiGian;
        await db.SaveChangesAsync(ct);
        var sellerId = await db.CuaHang.Where(s => s.MaCuaHang == convo.MaCuaHang).Select(s => s.MaNguoiBan).FirstAsync(ct);
        return new SavedMessage(message, convo.MaCuaHang, convo.MaNguoiMua, sellerId);
    }
}
