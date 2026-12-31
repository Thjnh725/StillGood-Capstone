using System.Security.Cryptography;
using System.Text;
namespace StillGood.Api.V2.Security;

// Encrypts a bank account number before it is stored (AES-256-GCM, a fresh nonce each time). Without a dedicated key
// the key is derived from the JWT secret, so rotating that secret makes stored numbers unreadable: set
// BankInfo:EncryptionKey (base64 of 32 bytes) on any environment that keeps real data.
public interface IBankInfoProtector
{
    string Protect(string plain);
    string Unprotect(string protectedValue);
}

public sealed class BankInfoProtector : IBankInfoProtector
{
    private readonly byte[] key;

    public BankInfoProtector(IConfiguration config)
    {
        var configured = config["BankInfo:EncryptionKey"];
        if (!string.IsNullOrWhiteSpace(configured))
        {
            key = Convert.FromBase64String(configured);
            if (key.Length != 32)
                throw new InvalidOperationException("BankInfo:EncryptionKey must be the base64 of exactly 32 bytes.");
        }
        else
        {
            var secret = config["JwtOptions:SecretKey"] ?? "";
            if (Encoding.UTF8.GetByteCount(secret) < 32)
                throw new InvalidOperationException("Configure BankInfo:EncryptionKey or a JWT secret of at least 32 bytes.");
            key = SHA256.HashData(Encoding.UTF8.GetBytes("stillgood-bank-info|" + secret));
        }
    }

    public string Protect(string plain)
    {
        var nonce = RandomNumberGenerator.GetBytes(12);
        var data = Encoding.UTF8.GetBytes(plain);
        var cipher = new byte[data.Length];
        var tag = new byte[16];
        using var aes = new AesGcm(key, 16);
        aes.Encrypt(nonce, data, cipher, tag);
        return Convert.ToBase64String([.. nonce, .. tag, .. cipher]);
    }

    public string Unprotect(string protectedValue)
    {
        var all = Convert.FromBase64String(protectedValue);
        if (all.Length < 28)
            throw new CryptographicException("Stored value is too short.");
        var plain = new byte[all.Length - 28];
        using var aes = new AesGcm(key, 16);
        aes.Decrypt(all.AsSpan(0, 12), all.AsSpan(28), all.AsSpan(12, 16), plain);
        return Encoding.UTF8.GetString(plain);
    }
}
