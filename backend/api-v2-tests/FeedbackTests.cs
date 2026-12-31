using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Controllers;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.DTOs.Reviews;
using StillGood.Api.V2.DTOs.Complaints;
using StillGood.Api.V2.DTOs.Refunds;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class FeedbackTests
{
    public static async Task Run(V2DbContext db)
    {
        void Check(bool condition, string name) { if (!condition) throw new Exception(name); Console.WriteLine("PASS " + name); }
        async Task Denied(Func<Task> action, int status, string name) {
            try { await action(); throw new Exception("Expected rejection: " + name); }
            catch (ApiException error) { Check(error.Status == status, name); }
        }
        Check(FeedbackRules.Images(["https://images.test/a.jpg", "https://images.test/a.jpg"]).Length == 1, "evidence URLs deduplicated");
        foreach (var urls in new[] { new[] { "http://images.test/a.jpg" }, new[] { "javascript:alert(1)" }, new[] { "" }, new string[] { null! }, Enumerable.Range(1, 6).Select(i => $"https://images.test/{i}.jpg").ToArray() })
            await Denied(() => { FeedbackRules.Images(urls); return Task.CompletedTask; }, 400, "invalid evidence rejected");
        Check(!FeedbackRules.Next("SUBMITTED").Contains("RESOLVED"), "cannot resolve without verification");
        Check(FeedbackRules.Next("IN_REVIEW").Contains("NEEDS_EVIDENCE"), "verification can request evidence");
        Check(FeedbackRules.Next("ACCEPTED").SequenceEqual(new[] { "RESOLVING" }), "accepted complaint must enter resolution");
        Check(FeedbackRules.Next("CLOSED").Length == 0, "closed complaint is terminal");
        Check(FeedbackRules.Next("SUBMITTED").Contains("AWAITING_SELLER") && FeedbackRules.Next("IN_REVIEW").Contains("AWAITING_SELLER"), "staff can hand a complaint to the seller");
        Check(FeedbackRules.Next("SUBMITTED").OrderBy(x => x).SequenceEqual(new[] { "AWAITING_SELLER", "NEEDS_EVIDENCE", "REJECTED" }), "a new complaint is handed on or rejected, never parked in a meaningless started-reviewing step");
        Check(FeedbackRules.Next("AWAITING_SELLER").SequenceEqual(new[] { "IN_REVIEW" }), "a complaint waiting for the seller can only go back to review");
        Check(!FeedbackRules.Next("ACCEPTED").Contains("APPEALED") && !FeedbackRules.Next("IN_REVIEW").Contains("APPEALED"), "staff cannot appeal on the seller's behalf");
        Check(FeedbackRules.Next("APPEALED").OrderBy(x => x).SequenceEqual(new[] { "ACCEPTED", "REJECTED" }), "an appeal ends in upheld or overturned");
        Check(FeedbackRules.Next("RESOLVING").Contains("CLOSED"), "a stuck complaint can be closed");
        Check(FeedbackRules.HttpsUrl(null) == null && FeedbackRules.HttpsUrl("https://img.test/p.jpg") == "https://img.test/p.jpg", "proof URL accepts https");
        foreach (var bad in new[] { "http://img.test/p.jpg", "javascript:alert(1)", "not a url" })
            await Denied(() => { FeedbackRules.HttpsUrl(bad); return Task.CompletedTask; }, 400, "proof URL must be https");
        var reviews = new ReviewService(db, null!);
        var complaints = new ComplaintService(db, null!, null!, null!);
        var seller = new RequestActor(9, "Seller");
        var buyer = new RequestActor(1, "Buyer");
        await Denied(() => reviews.Create(seller, new ReviewRequest(1, 5, null, "OK"), default), 403, "seller cannot review purchases");
        await Denied(() => reviews.Create(buyer, new ReviewRequest(1, 0, null, "OK"), default), 400, "zero star review rejected");
        await Denied(() => reviews.Create(buyer, new ReviewRequest(1, 5, null, " "), default), 400, "empty review rejected");
        await Denied(() => reviews.Report(seller, 1, new ReviewReportRequest("Report"), default), 403, "seller cannot report as customer");
        await Denied(() => reviews.Moderate(seller, 1, new ReviewModerationRequest(true, "Remove"), default), 403, "seller cannot remove review");
        await Denied(() => reviews.Moderate(new RequestActor(2, "Staff"), 1, new ReviewModerationRequest(true, "Remove"), default), 403, "review moderation reserved for admin");
        await Denied(() => complaints.Status(buyer, 1, new ComplaintStatusRequest("ACCEPTED", "OK"), default), 403, "buyer cannot accept own complaint");
        await Denied(() => complaints.Evidence(seller, 1, new ComplaintEvidenceRequest("Evidence"), default), 403, "seller cannot submit buyer evidence");
        await Denied(() => complaints.SellerResponse(buyer, 1, new ComplaintSellerResponseRequest("DISAGREE", null, "Reply"), default), 403, "buyer cannot answer for the seller");
        await Denied(() => complaints.Appeal(buyer, 1, new ComplaintEvidenceRequest("Appeal"), default), 403, "buyer cannot appeal");
        await Denied(() => complaints.Replacement(buyer, 1, new ComplaintReplacementRequest(null, "Delivered"), default), 403, "buyer cannot record the replacement delivery");
        await Denied(() => complaints.ConfirmReplacement(seller, 1, default), 403, "seller cannot confirm receipt of the replacement");
        var query = (IQueryable<DanhGiaSanPham>)typeof(ReviewService).GetMethod("OrderProductReviews", BindingFlags.Instance | BindingFlags.NonPublic)!.Invoke(reviews, [9597, 7])!;
        var sql = query.Where(x => x.MaNguoiMua == 123).ToQueryString();
        Check(sql.Contains("MaSanPham") && sql.Contains("MaNguoiMua") && sql.Contains("MaDonHang") && sql.Contains("9597"), "review uniqueness is scoped to the current order and product");
        var moderation = typeof(ReviewsController).GetMethod("Moderate")!.GetCustomAttribute<AuthorizeAttribute>()!;
        Check(moderation.Roles == "Admin", "moderation endpoint enforces Admin role");
        Check(typeof(ComplaintsController).GetMethod("Evidence")!.GetCustomAttribute<AuthorizeAttribute>()!.Roles == "Buyer", "evidence endpoint enforces Buyer role");
        foreach (var (method, roles) in new[] { ("SellerResponse", "Seller"), ("SellerAcceptResult", "Seller"), ("Appeal", "Seller"), ("Replacement", "Staff,Admin,Seller"), ("ConfirmReplacement", "Buyer"),
                     ("ReplacementNotReceived", "Buyer"), ("VerifyReplacement", "Staff,Admin"), ("Withdraw", "Buyer"), ("RequestReview", "Buyer") })
            Check(typeof(ComplaintsController).GetMethod(method)!.GetCustomAttribute<AuthorizeAttribute>()!.Roles == roles, $"{method} endpoint enforces {roles}");

        // --- Two tiers: who may do what, and what each tier costs the store ---
        var staff = new RequestActor(2, "Staff");
        await Denied(() => complaints.Withdraw(seller, 1, new ComplaintWithdrawRequest(), default), 403, "seller cannot withdraw the buyer's request");
        await Denied(() => complaints.Withdraw(staff, 1, new ComplaintWithdrawRequest(), default), 403, "staff cannot withdraw the buyer's request");
        await Denied(() => complaints.RequestReview(seller, 1, new ComplaintEvidenceRequest("Please review again"), default), 403, "seller cannot ask for a buyer's review");
        await Denied(() => complaints.RequestReview(buyer, 1, new ComplaintEvidenceRequest("short"), default), 400, "a review request needs a real reason");
        await Denied(() => complaints.ReplacementNotReceived(seller, 1, new ComplaintEvidenceRequest("It never arrived at all"), default), 403, "seller cannot report the replacement as not received");
        await Denied(() => complaints.ReplacementNotReceived(buyer, 1, new ComplaintEvidenceRequest("short"), default), 400, "not-received report needs a description");
        await Denied(() => complaints.VerifyReplacement(buyer, 1, new ComplaintReplacementVerifyRequest("RECEIVED", "The buyer did receive it", "https://img.test/p.jpg"), default), 403, "buyer cannot verify their own delivery");
        await Denied(() => complaints.VerifyReplacement(seller, 1, new ComplaintReplacementVerifyRequest("RECEIVED", "The buyer did receive it", "https://img.test/p.jpg"), default), 403, "seller cannot verify their own delivery");
        await Denied(() => complaints.VerifyReplacement(staff, 1, new ComplaintReplacementVerifyRequest("RECEIVED", "short", "https://img.test/p.jpg"), default), 400, "verification needs a written basis");
        await Denied(() => complaints.VerifyReplacement(staff, 1, new ComplaintReplacementVerifyRequest("RECEIVED", "The buyer did receive it", null), default), 400, "declaring a delivery received needs evidence");
        await Denied(() => complaints.VerifyReplacement(staff, 1, new ComplaintReplacementVerifyRequest("RECEIVED", "The buyer did receive it", "http://img.test/p.jpg"), default), 400, "delivery evidence must be https");
        await Denied(() => complaints.Create(buyer, new ComplaintRequest(1, "DAMAGED", "Title", "Describe the problem", ["https://images.test/a.jpg"]), default), 400, "a request must say whether the buyer wants an exchange or a refund");
        await Denied(() => complaints.Create(buyer, new ComplaintRequest(1, "DAMAGED", "Title", "Describe the problem", ["https://images.test/a.jpg"], "PARTIAL_REFUND"), default), 400, "only exchange or full refund can be requested");
        await Denied(() => complaints.Create(seller, new ComplaintRequest(1, "DAMAGED", "Title", "Describe the problem", ["https://images.test/a.jpg"], "REPLACE"), default), 403, "seller cannot file a request");
        Check(!FeedbackRules.ChargesStore(FeedbackRules.Tier1) && FeedbackRules.ChargesStore(FeedbackRules.Tier2), "only a complaint decided by an admin costs the store anything");
        Check(FeedbackRules.Tier2 == 2 && FeedbackRules.Tier1 == 1, "tier numbers match the database default (old complaints are tier 2)");

        // A buyer may withdraw until something irreversible has happened.
        foreach (var open in new[] { "SUBMITTED", "AWAITING_SELLER", "IN_REVIEW", "NEEDS_EVIDENCE" })
            Check(FeedbackRules.CanWithdraw(open, FeedbackRules.Tier2, false, false), $"withdrawal allowed while {open}");
        foreach (var decided in new[] { "ACCEPTED", "APPEALED", "REJECTED", "RESOLVED", "CLOSED" })
            Check(!FeedbackRules.CanWithdraw(decided, FeedbackRules.Tier1, false, false), $"withdrawal refused once {decided}");
        Check(FeedbackRules.CanWithdraw("RESOLVING", FeedbackRules.Tier1, false, false), "withdrawal allowed after the seller agreed but before anything was sent or paid");
        Check(!FeedbackRules.CanWithdraw("RESOLVING", FeedbackRules.Tier1, true, false), "withdrawal refused once the replacement was handed over");
        Check(!FeedbackRules.CanWithdraw("RESOLVING", FeedbackRules.Tier1, false, true), "withdrawal refused once the refund is being paid");
        Check(!FeedbackRules.CanWithdraw("RESOLVING", FeedbackRules.Tier2, false, false), "a complaint an admin accepted cannot be withdrawn");

        // One live request per product; a withdrawn one may be filed again exactly once; any other ending is final.
        Check(FeedbackRules.FilingBlock([]) == null, "first filing is allowed");
        Check(FeedbackRules.FilingBlock([("CLOSED", "WITHDRAWN")]) == null, "a withdrawn request may be filed again");
        Check(FeedbackRules.FilingBlock([("CLOSED", "WITHDRAWN"), ("CLOSED", "WITHDRAWN")]) != null, "a product cannot be filed a third time");
        Check(FeedbackRules.FilingBlock([("AWAITING_SELLER", null)]) != null, "no second request while one is open");
        Check(FeedbackRules.FilingBlock([("REJECTED", null)]) != null && FeedbackRules.FilingBlock([("CLOSED", null)]) != null && FeedbackRules.FilingBlock([("RESOLVED", null)]) != null, "a decided complaint is final for that product");
        Check(FeedbackRules.FilingBlock([("CLOSED", "EVIDENCE_TIMEOUT")]) != null, "a complaint closed for missing evidence is not a withdrawal");
        Check(FeedbackRules.FilingBlock([("CLOSED", "WITHDRAWN"), ("IN_REVIEW", null)]) != null, "a re-filing that is open blocks another");
        Check(FeedbackRules.ReplacementShipWindow == TimeSpan.FromDays(5) && FeedbackRules.SellerResponseWindow == TimeSpan.FromHours(24), "tier-1 deadlines: seller answers in 24 hours, ships a replacement in 5 days");

        // --- Claim window by remaining shelf life (ComplaintPolicy) ---
        var received = new DateTime(2026, 10, 3, 5, 0, 0, DateTimeKind.Utc); // 12:00 in Vietnam on the 3rd
        DateTime ExpiryInDays(int days) => received.AddDays(days);
        foreach (var (days, band, window, remedies) in new[] {
            (0, ComplaintPolicy.Under7, TimeSpan.FromHours(12), 1), (1, ComplaintPolicy.Under7, TimeSpan.FromHours(12), 1), (6, ComplaintPolicy.Under7, TimeSpan.FromHours(12), 1),
            (7, ComplaintPolicy.From7To15, TimeSpan.FromDays(2), 2), (8, ComplaintPolicy.From7To15, TimeSpan.FromDays(2), 2), (14, ComplaintPolicy.From7To15, TimeSpan.FromDays(2), 2), (15, ComplaintPolicy.From7To15, TimeSpan.FromDays(2), 2),
            (16, ComplaintPolicy.Over15, TimeSpan.FromDays(3), 2), (30, ComplaintPolicy.Over15, TimeSpan.FromDays(3), 2) })
        {
            var claim = ComplaintPolicy.Evaluate(ExpiryInDays(days), received);
            Check(claim.DaysLeftAtReceipt == days && claim.Band == band && claim.Deadline == received + window && claim.Remedies.Length == remedies, $"{days} days left at receipt: {band}, window {window}, {remedies} remedy option(s)");
        }
        Check(ComplaintPolicy.Evaluate(ExpiryInDays(6), received).Remedies.SequenceEqual(new[] { "FULL_REFUND" }), "under 7 days left allows a refund only");
        Check(ComplaintPolicy.Evaluate(ExpiryInDays(7), received).Remedies.SequenceEqual(new[] { "REPLACE", "FULL_REFUND" }), "7 days left allows exchange or refund");
        Check(ComplaintPolicy.Evaluate(ExpiryInDays(-1), received).Band == ComplaintPolicy.Under7, "goods already expired at receipt fall in the shortest window");
        // Calendar days in Vietnam time, not 24-hour blocks: received 23:30 VN on the 3rd, expiry 00:10 VN on the 10th is still 7 days.
        var lateEvening = new DateTime(2026, 10, 3, 16, 30, 0, DateTimeKind.Utc);
        Check(ComplaintPolicy.DaysLeft(new DateTime(2026, 10, 9, 17, 10, 0, DateTimeKind.Utc), lateEvening) == 7, "shelf life counts Vietnam calendar days");
        var openClaim = ComplaintPolicy.Evaluate(ExpiryInDays(10), received);
        Check(ComplaintPolicy.IsOpen(openClaim, openClaim.Deadline.AddSeconds(-1)), "a request just before the deadline is accepted");
        Check(ComplaintPolicy.IsOpen(openClaim, openClaim.Deadline), "a request exactly at the deadline is accepted");
        Check(!ComplaintPolicy.IsOpen(openClaim, openClaim.Deadline.AddSeconds(1)), "a request after the deadline is refused");
        var none = Array.Empty<ComplaintPolicy.Earlier>();
        Check(!ComplaintPolicy.Resolve(false, received, ExpiryInDays(10), none, received).CanFile, "an order that is not completed cannot be complained about");
        var noData = ComplaintPolicy.Resolve(true, null, ExpiryInDays(10), none, received);
        Check(!noData.CanFile && !noData.ExceptionAllowed && noData.Reason != null, "no receipt record means no countdown and nothing can be filed");
        var inWindow = ComplaintPolicy.Resolve(true, received, ExpiryInDays(10), none, received.AddHours(5));
        Check(inWindow.CanFile && inWindow.Deadline == received.AddDays(2), "inside the window the buyer can file");
        var after = ComplaintPolicy.Resolve(true, received, ExpiryInDays(10), none, received.AddDays(2).AddMinutes(1));
        Check(!after.CanFile && after.ExceptionAllowed && after.Reason != null, "after the window only the special-problem report stays available");
        Check(ComplaintPolicy.Resolve(true, received, ExpiryInDays(3), none, received.AddHours(13)).CanFile == false, "a short-dated item is closed after 12 hours");
        Check(ComplaintPolicy.Resolve(true, received, ExpiryInDays(3), none, received.AddHours(11)).CanFile, "a short-dated item is still open at 11 hours");
        var decidedEarlier = new ComplaintPolicy.Earlier(1, "RESOLVED", null, "FULL_REFUND", null, null, null);
        Check(!ComplaintPolicy.Resolve(true, received, ExpiryInDays(20), [decidedEarlier], received).ExceptionAllowed, "a decided request blocks a new one, special reports included");
        // A replacement, once received, may be questioned once, judged by its own receipt time and expiry date.
        var replacedAt = received.AddDays(3);
        var replaced = new ComplaintPolicy.Earlier(1, "CLOSED", null, "REPLACE", replacedAt, replacedAt.AddDays(4), null);
        var followUp = ComplaintPolicy.Resolve(true, received, ExpiryInDays(60), [replaced], replacedAt.AddHours(2));
        Check(followUp.FollowUp && followUp.ParentId == 1 && followUp.CanFile && followUp.Band == ComplaintPolicy.Under7 && followUp.Deadline == replacedAt.AddHours(12), "a follow-up about a replacement uses the replacement's expiry and receipt time");
        Check(!ComplaintPolicy.Resolve(true, received, ExpiryInDays(60), [replaced, new ComplaintPolicy.Earlier(2, "AWAITING_SELLER", null, null, null, null, 1)], replacedAt).CanFile, "only one follow-up per replacement");
        Check(!ComplaintPolicy.Resolve(true, received, ExpiryInDays(60), [new ComplaintPolicy.Earlier(1, "CLOSED", null, "FULL_REFUND", null, null, null)], replacedAt).FollowUp, "a refund is not followed up");
        Check(ComplaintPolicy.ExceptionReasons.OrderBy(x => x).SequenceEqual(new[] { "EXPIRED_AT_DELIVERY", "EXPIRY_MISMATCH", "FOOD_SAFETY", "HIDDEN_DEFECT", "LEGAL" }), "special-problem reasons cover hidden defects, wrong expiry, food safety, expired goods and legal cases");
        await Denied(() => complaints.Create(buyer, new ComplaintRequest(1, "DAMAGED", "Title", "Describe the problem", ["https://images.test/a.jpg"], null, "SOMETHING_ELSE"), default), 400, "an unknown special-problem reason is refused");
        await Denied(() => complaints.Create(buyer, new ComplaintRequest(1, "DAMAGED", "Title", "Describe the problem", null, null, "FOOD_SAFETY"), default), 400, "a special-problem report also needs evidence");
        await Denied(() => complaints.Create(seller, new ComplaintRequest(1, "DAMAGED", "Title", "Describe the problem", ["https://images.test/a.jpg"], null, "FOOD_SAFETY"), default), 403, "a seller cannot file a special-problem report");

        // --- Manual refund and bank details (no buyer wallet) ---
        var testConfig = new Microsoft.Extensions.Configuration.ConfigurationManager();
        testConfig["JwtOptions:SecretKey"] = new string('k', 40);
        testConfig["BankInfo:EncryptionKey"] = "";
        var protector = new BankInfoProtector(testConfig);
        var fallbackCipher = protector.Protect("0123456789");
        testConfig["BankInfo:EncryptionKey"] = Convert.ToBase64String(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes("stillgood-bank-info|" + testConfig["JwtOptions:SecretKey"])));
        Check(new BankInfoProtector(testConfig).Unprotect(fallbackCipher) == "0123456789", "an explicit key derived from the existing JWT preserves fallback-encrypted bank details");
        var banks = new BankInfoService(db, protector);
        await Denied(() => banks.Save(seller, 1, new BankInfoRequest("Vietcombank", "0123456789", "NGUYEN VAN A"), default), 403, "a seller cannot enter the buyer's bank details");
        await Denied(() => banks.Save(staff, 1, new BankInfoRequest("Vietcombank", "0123456789", "NGUYEN VAN A"), default), 403, "staff cannot enter the buyer's bank details");
        await Denied(() => banks.Save(buyer, 1, new BankInfoRequest("Vietcombank", "12ab", "NGUYEN VAN A"), default), 400, "a bank account number must be digits");
        await Denied(() => banks.Save(buyer, 1, new BankInfoRequest("Vietcombank", "123", "NGUYEN VAN A"), default), 400, "a bank account number that is too short is refused");
        await Denied(() => banks.Save(buyer, 1, new BankInfoRequest("Vietcombank", "0123456789", "123"), default), 400, "an account holder name must be a name");
        await Denied(() => banks.Save(buyer, 1, new BankInfoRequest(" ", "0123456789", "NGUYEN VAN A"), default), 400, "a bank name is required");
        await Denied(() => banks.Reveal(buyer, 1, default), 403, "a buyer cannot read full bank details through the staff route");
        await Denied(() => banks.Reveal(seller, 1, default), 403, "a seller cannot read bank details");
        await Denied(() => banks.Masked(seller, 1, default), 403, "a seller cannot read even the masked bank details");
        await Denied(() => banks.Masked(staff, 1, default), 403, "the masked view belongs to the buyer; staff use the logged route");
        var sealedNumber = protector.Protect("0123456789");
        Check(!sealedNumber.Contains("0123456789") && protector.Unprotect(sealedNumber) == "0123456789", "an account number is stored encrypted and reads back");
        Check(protector.Protect("0123456789") != sealedNumber, "encrypting the same number twice gives different stored values");
        Check(typeof(ComplaintsController).GetMethod("SaveBankInfo")!.GetCustomAttribute<AuthorizeAttribute>()!.Roles == "Buyer" && typeof(ComplaintsController).GetMethod("BankInfo")!.GetCustomAttribute<AuthorizeAttribute>()!.Roles == "Buyer", "bank details are written and masked-read by the buyer only");
        Check(typeof(RefundsController).GetCustomAttribute<AuthorizeAttribute>()!.Roles == "Staff,Admin", "the refund routes, including the full bank details route, are staff/admin only");
        Check(FeedbackRules.RefundInFlight.SequenceEqual(new[] { "AWAITING_BANK_INFO", "PENDING", "PROCESSING" }) && FeedbackRules.RefundReserved.Contains("SUCCEEDED") && !FeedbackRules.RefundInFlight.Contains("SUCCEEDED"), "a refund waiting for bank details still counts as in flight");

        // --- Store lock rule ---
        Check(ViolationRules.DefaultLockCount == 6 && ViolationRules.DefaultLockDays == 7 && ViolationRules.DefaultWindowDays == 30, "defaults: lock at 6 accepted complaints in 30 days for 7 days");
        foreach (var (count, expected) in new[] { (0, ViolationRules.Action.None), (2, ViolationRules.Action.None), (4, ViolationRules.Action.Warn), (5, ViolationRules.Action.Warn), (6, ViolationRules.Action.Lock), (9, ViolationRules.Action.Lock) })
            Check(ViolationRules.Decide(count, ViolationRules.DefaultWarningCount, ViolationRules.DefaultLockCount, 0) == expected, $"{count} complaints in the window: {expected}");
        Check(ViolationRules.Decide(5, 3, 6, 1) == ViolationRules.Action.None, "an already warned store is not warned again");
        var now0 = new DateTime(2026, 10, 20, 0, 0, 0, DateTimeKind.Utc);
        Check(ViolationRules.CountFrom(now0, 30, null) == now0.AddDays(-30), "complaints older than 30 days fall outside the window");
        Check(ViolationRules.CountFrom(now0, 30, now0.AddDays(-5)) == now0.AddDays(-5), "after a lock the count starts again from the lock");
        Check(ViolationRules.CountFrom(now0, 30, now0.AddDays(-40)) == now0.AddDays(-30), "an old lock does not shorten the window");
    }
}
