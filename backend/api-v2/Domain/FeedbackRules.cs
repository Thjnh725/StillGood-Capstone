namespace StillGood.Api.V2.Domain;

public static class FeedbackRules
{
    public static readonly string[] ReviewTags = ["CHAT_LUONG", "DONG_GOI", "VAN_CHUYEN"];

    // Development may return loopback URLs with either Azure or local storage.
    // Production keeps accepting HTTPS only.
    public static bool AllowLocalHttpUploads { get; set; }

    private static bool AcceptedUrl(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Length > 500) return false;
        if (Uri.TryCreate(value, UriKind.Absolute, out var uri))
            return uri.Scheme == "https" || (AllowLocalHttpUploads && uri.Scheme == "http" && uri.IsLoopback);
        var key = value.TrimStart('/');
        return Integrations.AzureStorage.AzureStorageSettings.ValidKey(key);
    }

    public static string[] Images(string[]? values)
    {
        var images = (values ?? []).Distinct().ToArray();
        Guard.Require(images.Length <= 5 && images.All(AcceptedUrl), "Chỉ được đính kèm tối đa 5 ảnh HTTPS hợp lệ.");
        return images;
    }

    // A complaint needs real evidence: at least one photo or video of the product as received.
    public static string[] RequiredEvidence(string[]? values)
    {
        var images = Images(values);
        Guard.Require(images.Length > 0, "Cần đính kèm ít nhất một ảnh hoặc video thực tế làm bằng chứng.");
        return images;
    }

    public static string? Tags(string[]? values)
    {
        var tags = (values ?? []).Distinct().ToArray();
        Guard.Require(tags.All(ReviewTags.Contains), "Tag phân loại không hợp lệ.");
        return tags.Length > 0 ? string.Join(",", tags) : null;
    }

    // How long a buyer has to file, and what they may ask for, is decided by the remaining shelf life at receipt: see ComplaintPolicy.

    // A refund that has not been paid yet but still counts against the amount (waiting for bank details, waiting for the
    // admin's transfer, being transferred), and the same plus the ones already paid.
    public static readonly string[] RefundInFlight = ["AWAITING_BANK_INFO", "PENDING", "PROCESSING"];
    public static readonly string[] RefundReserved = ["AWAITING_BANK_INFO", "PENDING", "PROCESSING", "SUCCEEDED"];

    // Deadlines of the complaint workflow. Proposed defaults — confirm before go-live.
    public static readonly TimeSpan AcknowledgeWindow = TimeSpan.FromHours(24);   // admin should pick a complaint up within this
    public static readonly TimeSpan EvidenceWindow = TimeSpan.FromDays(4);        // buyer supplies requested evidence, else auto-closed
    public static readonly TimeSpan SellerResponseWindow = TimeSpan.FromHours(24); // seller replies (internal SLA), else the request goes to an admin
    public static readonly TimeSpan AppealWindow = TimeSpan.FromDays(3);          // seller appeals an acceptance, else it stands
    public static readonly TimeSpan ReplacementConfirmWindow = TimeSpan.FromDays(5); // buyer confirms receipt of the replacement, else assumed received

    // Seller must hand over agreed replacement goods within this time (tier 1), else the request becomes a complaint.
    public static readonly TimeSpan ReplacementShipWindow = TimeSpan.FromDays(5);
    // After an admin rejects a complaint the buyer may ask once for another admin to look again, within this time.
    public static readonly TimeSpan ReviewRequestWindow = TimeSpan.FromDays(3);
    // Filings per product line: the first, plus one more after the buyer withdrew it.
    public const int FilingLimit = 2;

    public const byte Tier1 = 1; // exchange/refund request between buyer and seller
    public const byte Tier2 = 2; // complaint decided by an admin (also every complaint filed before the two-tier flow)

    // Only tier 2 costs the store anything (fee, points, counting towards a warning or lock). A tier-1 request that the
    // seller agrees to is settled between the two sides, and one that merely reaches tier 2 is not punished until an admin accepts it.
    public static bool ChargesStore(byte tier) => tier != Tier1;

    // The buyer may withdraw until something irreversible has happened: a decision, a replacement on its way, money in flight.
    public static bool CanWithdraw(string status, byte tier, bool replacementHandedOver, bool refundStarted) => status switch
    {
        "SUBMITTED" or "AWAITING_SELLER" or "IN_REVIEW" or "NEEDS_EVIDENCE" => true,
        "RESOLVING" => tier == Tier1 && !replacementHandedOver && !refundStarted,
        _ => false,
    };

    // A product line has one live request at a time. After the buyer withdrew, one more filing is allowed; any other
    // ending (accepted, rejected, resolved, timed out) is final for that line. Returns the reason to refuse, or null.
    public static string? FilingBlock(IReadOnlyCollection<(string Status, string? CloseReason)> previous)
    {
        if (previous.Count == 0)
            return null;
        if (previous.Any(p => !(p.Status == "CLOSED" && p.CloseReason == "WITHDRAWN")))
            return "Sản phẩm này đã có yêu cầu hoặc khiếu nại đang xử lý hoặc đã được giải quyết. Mỗi sản phẩm chỉ có một yêu cầu tại một thời điểm — xem tiến trình tại mục Hỗ trợ.";
        if (previous.Count >= FilingLimit)
            return "Bạn đã rút và gửi lại yêu cầu cho sản phẩm này, không thể gửi thêm.";
        return null;
    }

    // Every state a complaint can be moved to by an admin/staff member (AWAITING_SELLER → IN_REVIEW
    // happens by the seller replying or by the deadline worker, and ACCEPTED → APPEALED is the seller's own action).
    public static string[] Next(string status) => status switch
    {
        "SUBMITTED" => ["AWAITING_SELLER", "NEEDS_EVIDENCE", "REJECTED"],
        "AWAITING_SELLER" => ["IN_REVIEW"],
        "NEEDS_EVIDENCE" => ["IN_REVIEW", "CLOSED"],
        "IN_REVIEW" => ["AWAITING_SELLER", "ACCEPTED", "REJECTED", "NEEDS_EVIDENCE"],
        "ACCEPTED" => ["RESOLVING"],
        "APPEALED" => ["ACCEPTED", "REJECTED"],
        "RESOLVING" => ["RESOLVED", "CLOSED"],
        "RESOLVED" or "REJECTED" => ["CLOSED"],
        _ => []
    };

    // Complaints that are still being worked on. Used wherever "open" matters (wallet hold, counters).
    public static readonly string[] ClosedStates = ["CLOSED", "RESOLVED", "REJECTED"];

    public static string? HttpsUrl(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
            return null;
        Guard.Require(AcceptedUrl(value), "Đường dẫn chứng từ phải là URL HTTPS hợp lệ.");
        return value;
    }
}
