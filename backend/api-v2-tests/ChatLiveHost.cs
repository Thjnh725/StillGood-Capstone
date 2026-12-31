using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.Tokens;
using StillGood.Api.V2.Controllers;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Extensions;
using StillGood.Api.V2.Hubs;
using StillGood.Api.V2.Middleware;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;
using StillGood.Api.V2.Services.Interfaces;

// Loopback-only host for real REST/JWT/SignalR integration tests. Uses the actual
// ChatController, ChatHub, ChatService and auth extension; no production app startup.
internal static class ChatLiveHost
{
    public static async Task Run(string connectionString)
    {
        var sql = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder(connectionString);
        if (sql.DataSource != "localhost" || !System.Text.RegularExpressions.Regex.IsMatch(sql.InitialCatalog,"^StillGoodChatTest_[a-f0-9]{32}$")) throw new Exception("Unsafe fixture database");
        var key = RandomNumberGenerator.GetBytes(64);
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = [], EnvironmentName = "ChatTest" });
        builder.Configuration.Sources.Clear();
        builder.Configuration.AddInMemoryCollection(new Dictionary<string,string?> {
            ["JwtOptions:SecretKey"] = Convert.ToBase64String(key), ["JwtOptions:Issuer"] = "chat-test", ["JwtOptions:Audience"] = "chat-test"
        });
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddDbContext<V2DbContext>(o => o.UseSqlServer(connectionString));
        builder.Services.AddScoped<IChatService,ChatService>();
        builder.Services.AddSingleton<IAccountService,FixtureAccounts>();
        builder.Services.AddSingleton<TokenRevocations>();
        builder.Services.AddMarketplaceAuthentication(builder.Configuration);
        builder.Services.AddControllers().AddApplicationPart(typeof(ChatController).Assembly);
        builder.Services.AddSignalR();
        await using var app = builder.Build();
        app.UseMiddleware<ExceptionMiddleware>(); app.UseAuthentication(); app.UseAuthorization();
        app.MapControllers(); app.MapHub<ChatHub>("/hubs/chat");
        await app.StartAsync();
        string Token(int id, string role, bool expired = false)
        {
            var token = new JwtSecurityToken("chat-test","chat-test", [new Claim(ClaimTypes.NameIdentifier,id.ToString()),new Claim(ClaimTypes.Role,role),new Claim("jti",Guid.NewGuid().ToString())],
                DateTime.UtcNow.AddHours(-1),expired ? DateTime.UtcNow.AddMinutes(-1) : DateTime.UtcNow.AddMinutes(10),new SigningCredentials(new SymmetricSecurityKey(System.Text.Encoding.UTF8.GetBytes(Convert.ToBase64String(key))),SecurityAlgorithms.HmacSha256));
            return new JwtSecurityTokenHandler().WriteToken(token);
        }
        // Synthetic, short-lived test tokens travel only over the runner's captured stdin/stdout pipe.
        // The runner must not echo this payload, persist it, or use a non-loopback URL.
        Console.WriteLine(JsonSerializer.Serialize(new { ready = true, url = app.Urls.Single(), buyer = Token(1,"Buyer"), seller = Token(2,"Seller"), outsider = Token(3,"Buyer"), otherSeller = Token(4,"Seller"), expired = Token(1,"Buyer",true), disabled = Token(999,"Buyer") }));
        await Console.In.ReadLineAsync();
        await app.StopAsync();
    }
    private sealed class FixtureAccounts : IAccountService
    {
        public Task<bool> IsAccountActive(RequestActor actor,CancellationToken ct) => Task.FromResult(actor.Id is >= 1 and <= 4);
    }
}
