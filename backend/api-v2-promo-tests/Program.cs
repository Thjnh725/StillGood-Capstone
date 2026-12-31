using Microsoft.Extensions.Configuration;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Domain.Promotions;

// Pure money tests: no database, no network. They cover the settlement, the discount allocation and the
// refund reversal; the cases that need real orders (voucher reservation races, payment failure/timeout,
// cancellation, end-to-end refunds) live in tests/promo-e2e.mjs, which drives the running API.
var failures = 0;
void Check(bool condition, string name)
{
    if (condition) Console.WriteLine($"PASS {name}");
    else { failures++; Console.WriteLine($"FAIL {name}"); }
}
void Eq(decimal actual, decimal expected, string name) => Check(actual == expected, $"{name} (got {actual:N0}, want {expected:N0})");

SettlementResult Settle(decimal gross, decimal seller, decimal platform, bool momo, PaymentFeePayer payer = PaymentFeePayer.Seller, decimal ship = 0) =>
    SettlementCalculator.Compute(new SettlementInput(gross, seller, platform, ship, momo, 0.05m, 0.02m, payer));

// CASE 1 — 100.000đ, no voucher, COD
var c1 = Settle(100_000, 0, 0, momo: false);
Eq(c1.BuyerPaid, 100_000, "case1 buyer pays list price");
Eq(c1.CommissionAmount, 5_000, "case1 commission 5%");
Eq(c1.PaymentFeeAmount, 0, "case1 COD has no gateway fee");
Eq(c1.SellerReceivable, 95_000, "case1 seller receivable");
Check(c1.Reconciles, "case1 reconciles");

// CASE 2 — seller voucher 20.000đ, COD: the seller carries the discount
var c2 = Settle(100_000, 20_000, 0, momo: false);
Eq(c2.BuyerPaid, 80_000, "case2 buyer pays 80.000");
Eq(c2.CommissionBase, 80_000, "case2 commission base = gross - seller discount");
Eq(c2.CommissionAmount, 4_000, "case2 commission 4.000");
Eq(c2.SellerReceivable, 76_000, "case2 seller receivable 76.000 (not 95.000)");
Eq(c2.PlatformSubsidy, 0, "case2 platform pays nothing");
Check(c2.Reconciles, "case2 reconciles");

// CASE 3 — seller voucher 20.000đ, MoMo: the fee is charged on what the buyer paid, 80.000
var c3 = Settle(100_000, 20_000, 0, momo: true);
Eq(c3.PaymentFeeBase, 80_000, "case3 gateway fee base is the 80.000 that passed through MoMo");
Eq(c3.PaymentFeeAmount, 1_600, "case3 gateway fee 2% of 80.000");
Eq(c3.SellerReceivable, 80_000 - 4_000 - 1_600, "case3 seller receivable 74.400");
Check(c3.Reconciles, "case3 reconciles");

// CASE 4 — platform voucher 20.000đ, MoMo: the seller does not carry it, the platform subsidises it
var c4 = Settle(100_000, 0, 20_000, momo: true);
Eq(c4.BuyerPaid, 80_000, "case4 buyer pays 80.000");
Eq(c4.CommissionBase, 100_000, "case4 commission base stays gross");
Eq(c4.CommissionAmount, 5_000, "case4 commission 5.000");
Eq(c4.PlatformSubsidy, 20_000, "case4 platform subsidy recorded");
Eq(c4.SellerReceivable, 100_000 - 5_000 - 1_600, "case4 seller receivable 93.400");
Eq(c4.PlatformNet, 5_000 - 20_000, "case4 platform net = commission - subsidy");
Check(c4.Reconciles, "case4 reconciles");

// CASE 5 — 200.000đ with a shop voucher 30.000đ AND a platform voucher 20.000đ
var c5 = Settle(200_000, 30_000, 20_000, momo: true);
Eq(c5.TotalDiscount, 50_000, "case5 total discount");
Eq(c5.BuyerPaid, 150_000, "case5 buyer pays 150.000");
Eq(c5.CommissionBase, 170_000, "case5 commission base 170.000");
Eq(c5.CommissionAmount, 8_500, "case5 commission 8.500");
Eq(c5.PaymentFeeAmount, 3_000, "case5 fee on 150.000");
Eq(c5.SellerReceivable, 170_000 - 8_500 - 3_000, "case5 seller receivable 158.500");
Eq(c5.PlatformSubsidy, 20_000, "case5 platform funds only its own 20.000");
Check(c5.Reconciles, "case5 reconciles: buyer paid 150.000 + subsidy 20.000 = seller + commission + fee");

// Fee payer is a policy, separate from how the fee is computed
var platformPays = Settle(100_000, 20_000, 0, momo: true, PaymentFeePayer.Platform);
Eq(platformPays.PaymentFeeAmount, 1_600, "payer=PLATFORM: fee is still computed on 80.000");
Eq(platformPays.SellerReceivable, 80_000 - 4_000, "payer=PLATFORM: seller is not charged the fee");
Check(platformPays.Reconciles, "payer=PLATFORM reconciles");
Eq(platformPays.PlatformNet, 4_000 - 1_600, "payer=PLATFORM: platform net = commission - fee");

// Shipping passes through the buyer total but is neither seller revenue nor fee base
var withShipping = Settle(100_000, 20_000, 0, momo: true, ship: 15_000);
Eq(withShipping.BuyerPaid, 95_000, "shipping is added to what the buyer pays");
Eq(withShipping.SellerReceivable, c3.SellerReceivable, "shipping does not change what the seller receives");

// Property: for any mix of discounts the books balance to the đồng
var rng = new Random(20261019);
var balanced = true;
for (var i = 0; i < 5000; i++)
{
    var gross = rng.Next(1, 400) * 1000m + rng.Next(0, 1000);
    var seller = Math.Min(gross, rng.Next(0, (int)gross + 1));
    var platform = Math.Min(gross - seller, rng.Next(0, (int)(gross - seller) + 1));
    var s = Settle(gross, seller, platform, rng.Next(2) == 0, rng.Next(2) == 0 ? PaymentFeePayer.Seller : PaymentFeePayer.Platform);
    balanced &= s.Reconciles && s.SellerReceivable >= 0 && s.GoodsPaid >= 0;
}
Check(balanced, "5.000 random orders reconcile and never go negative");

// Allocator: parts add up exactly, never exceed a line, and are deterministic
var allocOk = true;
for (var i = 0; i < 5000; i++)
{
    var n = rng.Next(1, 8);
    var weights = Enumerable.Range(0, n).Select(_ => (decimal)rng.Next(1, 90) * 1000 + rng.Next(0, 1000)).ToList();
    var total = rng.Next(0, (int)weights.Sum() + 1);
    var parts = PromotionAllocator.Allocate(total, weights);
    allocOk &= parts.Sum() == total && parts.Zip(weights).All(p => p.First >= 0 && p.First <= p.Second)
        && parts.SequenceEqual(PromotionAllocator.Allocate(total, weights));
}
Check(allocOk, "allocator: sum(parts) == discount, 0 <= part <= line, deterministic (5.000 random cases)");
var thirds = PromotionAllocator.Allocate(100, [100m, 100m, 100m]);
Check(thirds.Sum() == 100 && thirds[0] == 34 && thirds[1] == 33 && thirds[2] == 33, "allocator: 100 over 3 equal lines -> 34/33/33, remainder to the first line");
Eq(PromotionAllocator.Allocate(500, [100m, 100m]).Sum(), 200, "allocator: discount is capped at the order value");
var (sp, pp) = FundingSource.Split(33_333, 100);
Check(sp == 33_333 && pp == 0, "funding: shop voucher is 100% seller");
(sp, pp) = FundingSource.Split(33_333, 0);
Check(sp == 0 && pp == 33_333, "funding: platform voucher is 100% platform");
(sp, pp) = FundingSource.Split(10_001, 50);
Check(sp + pp == 10_001, "funding: a shared split still adds up exactly");
Check(FundingSource.ForScope("CUA_HANG") == ("SELLER", 100m) && FundingSource.ForScope("SAN") == ("PLATFORM", 0m), "funding: derived from voucher scope, not from the client");

// Refund reversal ---------------------------------------------------------------------------------------------
// The ledger of a settled order tells the reversal what was really charged.
RefundReversalResult Refund(SettlementResult s, int lineQty, int done, int take, decimal unit, decimal lineSeller, decimal linePlatform, decimal buyerRefund) =>
    RefundReversalCalculator.Compute(new RefundReversalInput(lineQty, done, take, unit, lineSeller, linePlatform, buyerRefund,
        s.Gross - s.SellerDiscount, s.CommissionAmount, s.SellerDiscount > 0));

// CASE 10 — full refund of the seller-voucher order (100.000đ, 20.000đ shop voucher, buyer paid 80.000, COD)
var r2 = Refund(c2, 1, 0, 1, 100_000, 20_000, 0, 80_000);
Eq(r2.BuyerNetCapacity, 80_000, "case10a buyer can get back at most what they paid");
Eq(r2.SellerRevenueReversal, 80_000, "case10a seller gives back 80.000, not 100.000");
Eq(r2.CommissionReversal, 4_000, "case10a commission 4.000 comes back");
Eq(r2.SellerDebit, 76_000, "case10a seller debit == what the seller was credited (76.000)");
Eq(c2.SellerReceivable - r2.SellerDebit, 0, "case10a after a full refund the seller is back to zero");
// ... and of the platform-voucher order
var r4 = Refund(c4, 1, 0, 1, 100_000, 0, 20_000, 80_000);
Eq(r4.PlatformSubsidyReversal, 20_000, "case10b platform recovers its whole 20.000 subsidy");
Eq(r4.SellerRevenueReversal, 100_000, "case10b seller gives back the 100.000 it earned");
Eq(r4.CommissionReversal, 5_000, "case10b commission 5.000 comes back");
Eq(r4.SellerDebit, 95_000, "case10b seller debit 95.000");
Eq(c4.SellerReceivable - r4.SellerDebit, -1_600, "case10b seller ends at -1.600: only the non-refundable gateway fee is left");
Eq(r4.PlatformNetCash, 15_000, "case10b platform nets +15.000 on the refund, undoing its -15.000");

// CASE 11 — partial refund of ONE unit of ONE item. Lines: A 1x60.000, B 2x70.000; shop voucher 30.000
// spread 9.000 / 21.000. Gross 200.000, buyer paid 170.000, commission 5% of 170.000.
var c11 = Settle(200_000, 30_000, 0, momo: false);
var first = Refund(c11, 2, 0, 1, 70_000, 21_000, 0, 59_000);
var second = Refund(c11, 2, 1, 1, 70_000, 21_000, 0, 60_000);
Eq(first.SellerDiscountShare + second.SellerDiscountShare, 21_000, "case11 the two halves of line B carry exactly its 21.000 discount");
Eq(first.BuyerNetCapacity + second.BuyerNetCapacity, 140_000 - 21_000, "case11 buyer capacity of line B = 119.000");
Check(first.SellerDebit > 0 && first.SellerDebit < r2.SellerDebit, "case11 refunding one unit debits only its share");
Eq(first.SellerRevenueReversal, 59_000, "case11 seller gives back what the buyer got for that unit");
// Refunding every unit of every line returns the seller exactly what was credited
var lineA = Refund(c11, 1, 0, 1, 60_000, 9_000, 0, 51_000);
var whole = lineA.SellerDebit + first.SellerDebit + second.SellerDebit;
Check(Math.Abs(c11.SellerReceivable - whole) <= 2, $"case11 refunding everything leaves the seller within rounding of zero (diff {c11.SellerReceivable - whole:N0})");

// A refund can never take back more than the buyer paid, and the books always balance
var refundOk = true;
for (var i = 0; i < 3000; i++)
{
    var qty = rng.Next(1, 6);
    var unit = rng.Next(5, 200) * 1000m;
    var gross = unit * qty;
    var seller = rng.Next(0, (int)gross / 2 + 1);
    var platform = rng.Next(0, (int)(gross - seller) / 2 + 1);
    var s = Settle(gross, seller, platform, rng.Next(2) == 0);
    var done = rng.Next(0, qty);
    var take = rng.Next(1, qty - done + 1);
    var cap = Refund(s, qty, done, take, unit, seller, platform, 1).BuyerNetCapacity;
    var refund = Math.Max(1, Math.Min(cap, rng.Next(1, (int)Math.Max(2, cap) + 1)));
    var r = Refund(s, qty, done, take, unit, seller, platform, refund);
    refundOk &= r.SellerDebit - r.BuyerRefund == r.PlatformSubsidyReversal - r.CommissionReversal   // money conserved
        && r.PlatformSubsidyReversal >= 0 && r.PlatformSubsidyReversal <= platform && r.CommissionReversal >= 0
        && r.SellerRevenueReversal <= unit * take;                                                    // never more than list price of the units
}
Check(refundOk, "3.000 random partial refunds: money conserved, subsidy reversal bounded, never above list price");

// ===================================================================================================
// Phase 2: shipping > 0, fee payer = PLATFORM, shop + platform vouchers together with shipping, refunds
// ===================================================================================================
const decimal Ship = 21_000;
var P = PaymentFeePayer.Platform;
var S = PaymentFeePayer.Seller;

// Shipping is something the buyer pays and the carrier gets: it never becomes seller revenue and never
// enters the gateway fee base (the fee is on the merchandise the buyer really paid for).
foreach (var payer in new[] { S, P })
{
    var tag = $"[payer={payer}]";
    var a = Settle(100_000, 20_000, 0, momo: true, payer, Ship);
    Eq(a.BuyerPaid, 80_000 + Ship, $"{tag} seller voucher + shipping: buyer pays goods 80.000 + shipping");
    Eq(a.GoodsPaid, 80_000, $"{tag} goods paid excludes shipping");
    Eq(a.PaymentFeeBase, 80_000, $"{tag} fee base is the 80.000 of merchandise, NOT {80_000 + Ship:N0}");
    Eq(a.PaymentFeeAmount, 1_600, $"{tag} fee 2% of merchandise only");
    Eq(a.CommissionBase, 80_000, $"{tag} commission base ignores shipping");
    Check(a.Reconciles, $"{tag} seller voucher + shipping reconciles");

    var b = Settle(100_000, 0, 20_000, momo: true, payer, Ship);
    Eq(b.BuyerPaid, 80_000 + Ship, $"{tag} platform voucher + shipping: buyer pays 80.000 + shipping");
    Eq(b.PaymentFeeBase, 80_000, $"{tag} platform voucher: fee base is merchandise only");
    Eq(b.CommissionBase, 100_000, $"{tag} platform voucher: commission base stays gross");
    Eq(b.PlatformSubsidy, 20_000, $"{tag} platform voucher: subsidy recorded");
    Check(b.Reconciles, $"{tag} platform voucher + shipping reconciles");

    var c = Settle(200_000, 30_000, 20_000, momo: true, payer, Ship);
    Eq(c.BuyerPaid, 150_000 + Ship, $"{tag} shop + platform + shipping: buyer pays 150.000 + shipping");
    Eq(c.PaymentFeeBase, 150_000, $"{tag} shop + platform + shipping: fee base 150.000");
    Eq(c.PaymentFeeAmount, 3_000, $"{tag} shop + platform + shipping: fee 3.000");
    Eq(c.CommissionAmount, 8_500, $"{tag} shop + platform + shipping: commission 8.500");
    Check(c.Reconciles, $"{tag} shop + platform + shipping reconciles");

    // COD with shipping: no gateway, so no fee whoever the payer is
    var cod = Settle(100_000, 20_000, 0, momo: false, payer, Ship);
    Eq(cod.PaymentFeeAmount, 0, $"{tag} COD + shipping has no gateway fee");
    Eq(cod.SellerReceivable, 76_000, $"{tag} COD + shipping: seller receivable 76.000");

    // Shipping never moves what the seller or the platform ends up with
    var noShip = Settle(100_000, 20_000, 0, momo: true, payer, 0);
    Eq(a.SellerReceivable, noShip.SellerReceivable, $"{tag} shipping does not change seller receivable");
    Eq(a.PlatformNet, noShip.PlatformNet, $"{tag} shipping does not change the platform result");
}

// Who bears the fee changes only who pays it
var sellerPays = Settle(100_000, 20_000, 0, momo: true, S, Ship);
var platformPays2 = Settle(100_000, 20_000, 0, momo: true, P, Ship);
Eq(platformPays2.SellerReceivable - sellerPays.SellerReceivable, 1_600, "payer=PLATFORM: the seller keeps exactly the fee the seller would have paid");
Eq(sellerPays.PlatformNet - platformPays2.PlatformNet, 1_600, "payer=PLATFORM: the platform is worse off by exactly that fee");
Eq(platformPays2.PaymentFeeChargedToSeller, 0, "payer=PLATFORM: nothing is charged to the seller");
Eq(platformPays2.PlatformNet, 4_000 - 1_600, "payer=PLATFORM: platform net = commission - fee absorbed");
var platformVoucherPlatformPays = Settle(100_000, 0, 20_000, momo: true, P, Ship);
Eq(platformVoucherPlatformPays.SellerReceivable, 95_000, "payer=PLATFORM + platform voucher: seller receives 100.000 - 5.000 commission");
Eq(platformVoucherPlatformPays.PlatformNet, 5_000 - 20_000 - 1_600, "payer=PLATFORM + platform voucher: commission - subsidy - fee");

// Refunds with shipping in the order. A refund never touches shipping (the carrier already moved the goods),
// so the buyer's ceiling is the merchandise they paid for and the seller reverses exactly what was booked.
foreach (var payer in new[] { S, P })
{
    var tag = $"[payer={payer}]";
    var s = Settle(100_000, 20_000, 0, momo: true, payer, Ship);
    var full = Refund(s, 1, 0, 1, 100_000, 20_000, 0, 80_000);
    Eq(full.BuyerNetCapacity, 80_000, $"{tag} refund ceiling is the 80.000 of merchandise, not {80_000 + Ship:N0}");
    Eq(full.SellerDebit, 76_000, $"{tag} full refund: seller gives back 76.000");
    // after a full refund the seller keeps nothing but the (non-refundable) fee they were charged
    Eq(s.SellerReceivable - full.SellerDebit, -s.PaymentFeeChargedToSeller, $"{tag} full refund: seller is left with exactly -fee they bore");
    if (payer == P) Eq(s.SellerReceivable - full.SellerDebit, 0, $"{tag} full refund: PLATFORM-paid fee leaves the seller at exactly zero");

    var p = Settle(100_000, 0, 20_000, momo: true, payer, Ship);
    var fullP = Refund(p, 1, 0, 1, 100_000, 0, 20_000, 80_000);
    Eq(fullP.PlatformSubsidyReversal, 20_000, $"{tag} platform voucher refund: subsidy fully recovered");
    Eq(p.SellerReceivable - fullP.SellerDebit, -p.PaymentFeeChargedToSeller, $"{tag} platform voucher refund: seller left with exactly -fee they bore");

    // both vouchers + shipping, two units, refunded one at a time
    var m = Settle(200_000, 30_000, 20_000, momo: true, payer, Ship);
    var u1 = Refund(m, 2, 0, 1, 100_000, 30_000, 20_000, 75_000);
    var u2 = Refund(m, 2, 1, 1, 100_000, 30_000, 20_000, 75_000);
    Eq(u1.PlatformSubsidyReversal + u2.PlatformSubsidyReversal, 20_000, $"{tag} two partial refunds recover exactly the 20.000 subsidy");
    Eq(u1.BuyerNetCapacity + u2.BuyerNetCapacity, 150_000, $"{tag} the two units' ceilings add up to what the buyer paid (150.000)");
    Check(Math.Abs(m.SellerReceivable - u1.SellerDebit - u2.SellerDebit + m.PaymentFeeChargedToSeller) <= 1, $"{tag} refunding both units leaves only the fee (diff {m.SellerReceivable - u1.SellerDebit - u2.SellerDebit + m.PaymentFeeChargedToSeller:N0})");
}

// Property: random orders WITH shipping and either payer. Shipping is never in the fee base, books balance,
// the buyer total is goods + shipping, and a full refund returns the seller to exactly -fee they bore.
var ok2 = true;
for (var i = 0; i < 5000; i++)
{
    var gross = rng.Next(1, 400) * 1000m + rng.Next(0, 1000);
    var seller = Math.Min(gross, rng.Next(0, (int)gross + 1));
    var platform = Math.Min(gross - seller, rng.Next(0, (int)(gross - seller) + 1));
    var ship = rng.Next(0, 60) * 1000m;
    var payer = rng.Next(2) == 0 ? S : P;
    var momo = rng.Next(2) == 0;
    var s = Settle(gross, seller, platform, momo, payer, ship);
    ok2 &= s.Reconciles && s.BuyerPaid == s.GoodsPaid + ship && s.PaymentFeeBase == (momo ? s.GoodsPaid : 0)
        && (payer == P ? s.PaymentFeeChargedToSeller == 0 : s.PaymentFeeChargedToSeller == s.PaymentFeeAmount)
        && s.SellerReceivable >= 0;
    // whole order as one line, refunded in full for what the buyer paid for the goods
    if (s.GoodsPaid > 0)
    {
        var r = Refund(s, 1, 0, 1, gross, seller, platform, s.GoodsPaid);
        ok2 &= Math.Abs(s.SellerReceivable - r.SellerDebit + s.PaymentFeeChargedToSeller) <= 1
            && r.PlatformSubsidyReversal == platform;
    }
}
Check(ok2, "5.000 random orders with shipping and both fee payers: reconcile, shipping outside fee base, full refund returns the seller to -fee");

// ===================================================================================================
// Hardening: the three money invariants, stated exactly as the business rules read
// ===================================================================================================
// 1. BuyerMerchandisePaid + PlatformDiscount == Gross - SellerDiscount
// 2. Gross - SellerDiscount == SellerReceivable + Commission + SellerPaidPaymentFee
// 3. PaymentFeePayer = PLATFORM  =>  SellerPaidPaymentFee == 0 (the fee is the platform's own expense)
foreach (var payer in new[] { S, P })
    foreach (var momo in new[] { true, false })
    {
        var x = Settle(200_000, 30_000, 20_000, momo, payer, Ship);
        var t = $"[{payer}, {(momo ? "MoMo" : "COD")}]";
        Check(x.BuyerMerchandisePaid + x.PlatformSubsidy == x.Gross - x.SellerDiscount, $"{t} invariant 1: buyer paid + platform discount = gross - seller discount");
        Check(x.Gross - x.SellerDiscount == x.SellerReceivable + x.CommissionAmount + x.SellerPaidPaymentFee, $"{t} invariant 2: gross - seller discount = receivable + commission + seller-paid fee");
        if (payer == P) Eq(x.SellerPaidPaymentFee, 0, $"{t} invariant 3: the seller pays no gateway fee");
        Check(x.PaymentFeeBase == (momo ? x.BuyerMerchandisePaid : 0), $"{t} fee base is the merchandise the buyer paid through the gateway (no shipping)");
    }
// every figure is a whole đồng: no fractional money can ever be booked
var allWhole = true;
for (var i = 0; i < 3000; i++)
{
    var g = rng.Next(1, 500) * 1000m + rng.Next(0, 1000);
    var sd = Math.Min(g, rng.Next(0, (int)g + 1));
    var s = Settle(g, sd, 0, rng.Next(2) == 0, rng.Next(2) == 0 ? S : P, rng.Next(0, 40) * 1000m);
    allWhole &= new[] { s.CommissionAmount, s.PaymentFeeAmount, s.SellerReceivable, s.PlatformSubsidy, s.BuyerPaid }.All(v => v == decimal.Truncate(v));
}
Check(allWhole, "3.000 random settlements book only whole-đồng amounts");
// allocation never drifts by a single đồng, including awkward remainders and many lines
var drift = false;
for (var i = 0; i < 20_000 && !drift; i++)
{
    var lines = rng.Next(1, 12);
    var w = Enumerable.Range(0, lines).Select(_ => (decimal)rng.Next(1, 900) * 100 + rng.Next(0, 100)).ToList();
    var d = rng.Next(0, (int)Math.Min(w.Sum(), int.MaxValue) + 1);
    var a = PromotionAllocator.Allocate(d, w);
    drift = a.Sum() != d || a.Zip(w).Any(p => p.First < 0 || p.First > p.Second);
    // the seller part and the platform part of the same discount, spread in sequence as checkout does
    var (sp2, pp2) = FundingSource.Split(d, rng.Next(0, 101));
    var sa = PromotionAllocator.Allocate(sp2, w);
    var pa = PromotionAllocator.Allocate(pp2, w.Select((v, k) => v - sa[k]).ToList());
    drift |= sa.Sum() + pa.Sum() != d || sa.Zip(pa).Zip(w).Any(t => t.First.First + t.First.Second > t.Second);
}
Check(!drift, "20.000 random allocations (incl. seller+platform split in sequence): parts always add to the discount exactly and never exceed a line");

// ===================================================================================================
// Current business policy: NO payment fee (Finance:MomoGatewayFeeRate = 0). The fee machinery above stays
// tested with a 2% rate; here the policy itself: nothing is charged, nobody is charged, the numbers are the
// plain "gross - seller discount - 5% commission" ones.
// ===================================================================================================
SettlementResult NoFee(decimal gross, decimal seller, decimal platform, bool momo, PaymentFeePayer payer = PaymentFeePayer.Seller, decimal ship = 0) =>
    SettlementCalculator.Compute(new SettlementInput(gross, seller, platform, ship, momo, 0.05m, 0m, payer));
var nf1 = NoFee(100_000, 20_000, 0, momo: true, ship: Ship);
Eq(nf1.PaymentFeeAmount, 0, "no-fee policy: shop voucher, MoMo, shipping: payment fee is 0");
Eq(nf1.SellerReceivable, 76_000, "no-fee policy: shop voucher -> seller receives 76.000 (not 74.400)");
Eq(nf1.CommissionAmount, 4_000, "no-fee policy: commission 5% of 80.000 = 4.000");
Eq(nf1.BuyerPaid, 80_000 + Ship, "no-fee policy: buyer pays goods + shipping");
Check(nf1.Reconciles, "no-fee policy: shop voucher reconciles");
var nf2 = NoFee(100_000, 0, 20_000, momo: true, ship: Ship);
Eq(nf2.SellerReceivable, 95_000, "no-fee policy: platform voucher -> seller receives 95.000 (not 93.400)");
Eq(nf2.PlatformSubsidy, 20_000, "no-fee policy: platform still funds its 20.000");
Eq(nf2.PlatformNet, 5_000 - 20_000, "no-fee policy: platform net = commission - subsidy, no fee term");
Check(nf2.Reconciles, "no-fee policy: platform voucher reconciles");
var nf3 = NoFee(200_000, 30_000, 20_000, momo: true, ship: Ship);
Eq(nf3.SellerReceivable, 170_000 - 8_500, "no-fee policy: shop + platform vouchers -> seller receives 161.500");
Check(nf3.Reconciles, "no-fee policy: both vouchers reconcile");
foreach (var (g, sd, pd) in new[] { (100_000m, 0m, 0m), (100_000m, 20_000m, 0m), (100_000m, 0m, 20_000m), (200_000m, 30_000m, 20_000m) })
{
    var onMomo = NoFee(g, sd, pd, true, S, Ship);
    var onCod = NoFee(g, sd, pd, false, S, Ship);
    var platformPayer = NoFee(g, sd, pd, true, P, Ship);
    Check(onMomo.SellerReceivable == onCod.SellerReceivable && onMomo.SellerReceivable == platformPayer.SellerReceivable && onMomo.PlatformNet == platformPayer.PlatformNet,
        $"no-fee policy: MoMo, COD and either 'fee payer' settle identically (gross {g:N0}, seller {sd:N0}, platform {pd:N0})");
    Eq(onMomo.PaymentFeeAmount + onMomo.PaymentFeeChargedToSeller, 0, $"no-fee policy: no fee anywhere (gross {g:N0}, seller {sd:N0}, platform {pd:N0})");
}
// the REAL service, not just the calculator: missing config means no fee; setting a rate switches the fee back on
DonHang OrderOf(decimal gross, decimal seller, decimal platform) => new() { TienHang = gross, GiamGia = seller + platform, GiamGiaNguoiBan = seller, GiamGiaSan = platform, PhiVanChuyen = Ship };
Microsoft.Extensions.Configuration.IConfiguration Cfg(params (string, string)[] kv) =>
    new Microsoft.Extensions.Configuration.ConfigurationBuilder().AddInMemoryCollection(kv.ToDictionary(x => x.Item1, x => (string?)x.Item2)).Build();
var bare = new StillGood.Api.V2.Services.Implementations.SettlementService(Cfg());
Eq(bare.GatewayFeeRate, 0, "SettlementService: with no configuration the payment fee rate is 0");
Eq(bare.ForOrder(OrderOf(100_000, 20_000, 0), "MOMO").SellerReceivable, 76_000, "SettlementService (no config): shop voucher + MoMo -> 76.000");
Eq(bare.ForOrder(OrderOf(100_000, 0, 20_000), "MOMO").SellerReceivable, 95_000, "SettlementService (no config): platform voucher + MoMo -> 95.000");
var explicitZero = new StillGood.Api.V2.Services.Implementations.SettlementService(Cfg(("Finance:CommissionRate", "0.05"), ("Finance:MomoGatewayFeeRate", "0")));
Eq(explicitZero.ForOrder(OrderOf(100_000, 20_000, 0), "MOMO").PaymentFeeAmount, 0, "SettlementService (rate 0 in appsettings): no fee");
var withFee = new StillGood.Api.V2.Services.Implementations.SettlementService(Cfg(("Finance:MomoGatewayFeeRate", "0.02")));
Eq(withFee.ForOrder(OrderOf(100_000, 20_000, 0), "MOMO").SellerReceivable, 74_400, "SettlementService: setting a 2% rate switches the fee back on (74.400) without any code change");
var withFeePlatform = new StillGood.Api.V2.Services.Implementations.SettlementService(Cfg(("Finance:MomoGatewayFeeRate", "0.02"), ("Finance:PaymentFeePayer", "PLATFORM")));
Eq(withFeePlatform.ForOrder(OrderOf(100_000, 20_000, 0), "MOMO").SellerReceivable, 76_000, "SettlementService: a 2% fee with payer=PLATFORM leaves the seller at 76.000");

ShippingUnitTests.Run((ok, name) => Check(ok, name));
ShippingVoucherTests.Run((ok, name) => Check(ok, name));

Console.WriteLine(failures == 0 ? "All promotion money and shipping tests passed." : $"{failures} FAILED");
return failures == 0 ? 0 : 1;
