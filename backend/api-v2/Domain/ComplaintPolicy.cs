namespace StillGood.Api.V2.Domain;

// How long a buyer has to file a request, and what they may ask for, decided by how much shelf life the goods had
// when they were received. The single place for these numbers: the API, the order page and the tests all use it.
public static class ComplaintPolicy
{
    public const string Under7 = "UNDER_7";
    public const string From7To15 = "FROM_7_TO_15";
    public const string Over15 = "OVER_15";

    public static readonly TimeSpan Under7Window = TimeSpan.FromHours(12);
    public static readonly TimeSpan From7To15Window = TimeSpan.FromDays(2);
    public static readonly TimeSpan Over15Window = TimeSpan.FromDays(3);

    private static readonly string[] RefundOnly = ["FULL_REFUND"];
    private static readonly string[] ReplaceOrRefund = ["REPLACE", "FULL_REFUND"];

    // Reasons a buyer may report after the ordinary window. They are never granted automatically: an admin decides.
    public static readonly string[] ExceptionReasons = ["HIDDEN_DEFECT", "EXPIRY_MISMATCH", "FOOD_SAFETY", "EXPIRED_AT_DELIVERY", "LEGAL"];

    // Vietnam time (UTC+7, no daylight saving) decides which calendar day an expiry or a receipt falls on.
    private static DateTime VietnamDay(DateTime utc) => utc.AddHours(7).Date;

    // Whole calendar days between the day the goods were received and the expiry day, in Vietnam time.
    // Received on the 3rd with expiry on the 10th is 7 days.
    public static int DaysLeft(DateTime expiryUtc, DateTime receivedUtc) => (VietnamDay(expiryUtc) - VietnamDay(receivedUtc)).Days;

    public sealed record Rule(string Band, TimeSpan Window, string[] Remedies);

    // Under 7 days: 12 hours, refund only. 7 up to and including 15 days: 2 days. More than 15 days: 3 days.
    public static Rule For(int daysLeft) =>
        daysLeft < 7 ? new Rule(Under7, Under7Window, RefundOnly)
        : daysLeft <= 15 ? new Rule(From7To15, From7To15Window, ReplaceOrRefund)
        : new Rule(Over15, Over15Window, ReplaceOrRefund);

    public sealed record Claim(string Band, int DaysLeftAtReceipt, DateTime ReceivedAt, DateTime Deadline, string[] Remedies);

    public static Claim Evaluate(DateTime expiryUtc, DateTime receivedUtc)
    {
        var days = DaysLeft(expiryUtc, receivedUtc);
        var rule = For(days);
        return new Claim(rule.Band, days, receivedUtc, receivedUtc + rule.Window, rule.Remedies);
    }

    // The last moment is still inside the window.
    public static bool IsOpen(Claim claim, DateTime nowUtc) => nowUtc <= claim.Deadline;

    // What is already on file for one product line, as far as the policy needs to know.
    public sealed record Earlier(int Id, string Status, string? CloseReason, string? Plan, DateTime? ReplacementReceivedAt, DateTime? ReplacementExpiry, int? ParentId);

    // What the order page and the API say about one product line. CanFile is the ordinary request; ExceptionAllowed is the
    // report for a special problem, which stays open after the window and is always decided by an admin.
    public sealed record View(string? Band, int? DaysLeftAtReceipt, DateTime? ReceivedAt, DateTime? Deadline, string[] Remedies,
        bool CanFile, bool ExceptionAllowed, bool FollowUp, int? ParentId, string? Reason);

    private static View Closed(string reason) => new(null, null, null, null, [], false, false, false, null, reason);

    // After a replacement was received, the buyer may file one more request about the replacement itself; its window runs
    // from receiving the replacement and uses the replacement's own expiry date.
    private static Earlier? FollowUpParent(IReadOnlyCollection<Earlier> earlier)
    {
        var parent = earlier.LastOrDefault(p => p.ParentId == null && p.Plan == "REPLACE" && p.ReplacementReceivedAt != null && p.Status is "RESOLVED" or "CLOSED");
        return parent == null || earlier.Any(p => p.ParentId == parent.Id) ? null : parent;
    }

    public static View Resolve(bool orderCompleted, DateTime? receivedUtc, DateTime lotExpiryUtc, IReadOnlyCollection<Earlier> earlier, DateTime nowUtc)
    {
        if (!orderCompleted)
            return Closed("Đơn hàng chưa hoàn thành.");
        if (receivedUtc == null)
            return Closed("Chưa có dữ liệu nhận hàng của đơn này.");
        var block = FeedbackRules.FilingBlock(earlier.Select(p => (p.Status, p.CloseReason)).ToList());
        var parent = block == null ? null : FollowUpParent(earlier);
        if (block != null && parent == null)
            return Closed(block);
        var expiry = parent?.ReplacementExpiry ?? lotExpiryUtc;
        var received = parent?.ReplacementReceivedAt ?? receivedUtc.Value;
        var claim = Evaluate(expiry, received);
        var open = IsOpen(claim, nowUtc);
        return new View(claim.Band, claim.DaysLeftAtReceipt, claim.ReceivedAt, claim.Deadline, claim.Remedies, open, true, parent != null, parent?.Id,
            open ? null : "Đã hết thời hạn gửi yêu cầu thông thường. Bạn vẫn có thể báo cáo vấn đề đặc biệt để quản trị viên xem xét.");
    }
}
