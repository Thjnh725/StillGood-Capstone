using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
namespace StillGood.Api.V2.Hubs;

/// Realtime chat, endpoint /hubs/chat (JWT via the access_token query string, see AuthenticationExtensions).
///   - "ReceiveMessage": full message, only to connections that joined that conversation's group
///     (JoinConversation checks the caller is its buyer or the store's owner).
///   - "ConversationUpdated": same payload to both participants' user groups, so their
///     conversation lists and unread badges update for threads they don't have open.
[Authorize]
public sealed class ChatHub(IChatService chat) : Hub
{
    public static string UserGroup(string role, int id) => $"user-{role.ToLowerInvariant()}-{id}";
    public static string ConversationGroup(int conversationId) => $"conversation-{conversationId}";

    public override async Task OnConnectedAsync()
    {
        var actor = CurrentUser.From(Context.User!);
        if (actor.Role is "Buyer" or "Seller")
            await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(actor.Role, actor.Id));
        await base.OnConnectedAsync();
    }

    public async Task JoinConversation(int conversationId)
    {
        var actor = CurrentUser.From(Context.User!);
        try
        {
            await chat.EnsureAccess(actor, conversationId, Context.ConnectionAborted);
        }
        catch (ApiException e)
        {
            throw new HubException(e.Message);
        }
        await Groups.AddToGroupAsync(Context.ConnectionId, ConversationGroup(conversationId), Context.ConnectionAborted);
    }

    // Leaving only removes this connection, so no access check is needed.
    public Task LeaveConversation(int conversationId) =>
        Groups.RemoveFromGroupAsync(Context.ConnectionId, ConversationGroup(conversationId), Context.ConnectionAborted);

    public async Task<object> SendMessage(int conversationId, string content)
    {
        var actor = CurrentUser.From(Context.User!);
        SavedMessage saved;
        try
        {
            // Validates access and stores the message; the sender comes from the token.
            saved = await chat.SaveMessage(actor, conversationId, content, Context.ConnectionAborted);
        }
        catch (ApiException e)
        {
            throw new HubException(e.Message);
        }
        var m = saved.Message;
        var payload = new
        {
            m.MaTinNhan,
            m.MaCuocTroChuyen,
            maCuaHang = saved.StoreId,
            m.NguoiGuiLoai,
            m.NguoiGuiId,
            m.NoiDung,
            m.ThoiGian,
        };
        // Broadcast only after the message is saved. Clients de-duplicate by MaTinNhan,
        // since the sender also gets the payload back as the result of this call.
        await Clients.Group(ConversationGroup(conversationId)).SendAsync("ReceiveMessage", payload, Context.ConnectionAborted);
        await Clients.Groups(UserGroup("Buyer", saved.BuyerId), UserGroup("Seller", saved.SellerId))
            .SendAsync("ConversationUpdated", payload, Context.ConnectionAborted);
        return payload;
    }
}
