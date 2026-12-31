using StillGood.Api.V2.Models;
using StillGood.Api.V2.Services.Implementations;

internal static class AuthSessionTests
{
    public static void Run()
    {
        var now = DateTime.UtcNow;
        void Check(bool condition, string name) { if (!condition) throw new Exception(name); Console.WriteLine("PASS " + name); }
        var session = new AuthSession { ExpiresAt = now.AddDays(30), LastUsedAt = now.AddHours(-23) };
        Check(AuthSessionService.IsValid(session, now), "normal session within 24-hour idle window");
        session.LastUsedAt = now.AddHours(-24);
        Check(!AuthSessionService.IsValid(session, now), "normal session expires at 24-hour idle boundary");
        session.RememberMe = true;
        Check(AuthSessionService.IsValid(session, now), "remembered session survives inactivity within 30 days");
        session.ExpiresAt = now;
        Check(!AuthSessionService.IsValid(session, now), "absolute expiration cannot be extended by refresh");
        session.ExpiresAt = now.AddDays(1); session.Revoked = true;
        Check(!AuthSessionService.IsValid(session, now), "revoked session rejected immediately");
    }
}
