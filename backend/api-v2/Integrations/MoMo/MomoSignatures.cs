using System.Globalization;
using System.Security.Cryptography;
using System.Text;
namespace StillGood.Api.V2.Integrations.MoMo;

public static class MomoSignatures
{
    public static string Hash(string key, string raw) => Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(key), Encoding.UTF8.GetBytes(raw))).ToLowerInvariant();
    public static string NotificationRaw(string accessKey, MomoIpn r) => $"accessKey={accessKey}&amount={r.Amount.ToString(CultureInfo.InvariantCulture)}&extraData={r.ExtraData}&message={r.Message}&orderId={r.OrderId}&orderInfo={r.OrderInfo}&orderType={r.OrderType}&partnerCode={r.PartnerCode}&payType={r.PayType}&requestId={r.RequestId}&responseTime={r.ResponseTime.ToString(CultureInfo.InvariantCulture)}&resultCode={r.ResultCode.ToString(CultureInfo.InvariantCulture)}&transId={r.TransId.ToString(CultureInfo.InvariantCulture)}";
    public static bool Verify(string key, string raw, string signature)
    {
        try
        {
            return CryptographicOperations.FixedTimeEquals(Convert.FromHexString(Hash(key, raw)), Convert.FromHexString(signature));
        }
        catch { return false; }
    }
}

