using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Hubs;

[Authorize(Roles = "Buyer,Seller")]
public sealed class NotificationHub : Hub
{
    public override async Task OnConnectedAsync()
    {
        var actor = CurrentUser.From(Context.User!);
        var vaiTro = NotificationRouting.RoleFor(actor.Role);
        if (vaiTro != null)
            await Groups.AddToGroupAsync(Context.ConnectionId, NotificationRouting.Group(vaiTro, actor.Id));
        await base.OnConnectedAsync();
    }
}
