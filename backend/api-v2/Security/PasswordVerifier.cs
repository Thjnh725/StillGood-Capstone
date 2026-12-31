namespace StillGood.Api.V2.Security;

public static class PasswordVerifier
{
    public static bool Verify(string password, string? hash)
    {
        if (hash == null || !hash.StartsWith("$2"))
            return false;
        try
        {
            return BCrypt.Net.BCrypt.Verify(password, hash);
        }
        catch { return false; }
    }

}

