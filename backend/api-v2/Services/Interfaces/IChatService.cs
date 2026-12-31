namespace StillGood.Api.V2.Services.Interfaces;

public interface IChatService
{
    Task<object> Conversations(RequestActor actor, string? search, CancellationToken ct);
    Task<object> StartOrGet(RequestActor actor, int storeId, CancellationToken ct);
    Task<object> Messages(RequestActor actor, int conversationId, int? before, CancellationToken ct);
    Task MarkRead(RequestActor actor, int conversationId, CancellationToken ct);
    Task<CuocTroChuyen> EnsureAccess(RequestActor actor, int conversationId, CancellationToken ct);
    Task<SavedMessage> SaveMessage(RequestActor actor, int conversationId, string content, CancellationToken ct);
}

public sealed class ConversationRow
{
    public int MaCuocTroChuyen { get; init; }
    public int MaCuaHang { get; init; }
    public int MaNguoiMua { get; init; }
    public DateTime UpdatedAt { get; init; }
    public string? StoreName { get; init; }
    public string? StoreImage { get; init; }
    public string? BuyerName { get; init; }
    public string? LastMessage { get; init; }
    public DateTime? LastMessageAt { get; init; }
    public string? LastSender { get; init; }
    public int UnreadCount { get; init; }
}

/// A stored message plus both participants, so the hub can notify exactly them.
public sealed record SavedMessage(TinNhan Message, int StoreId, int BuyerId, int SellerId);
