// Runs in a CHILD process whose time zone is set by the parent test (TZ=...). Prints the business results as JSON so the
// parent can check they are identical in every zone. "Now" is fixed: nothing here depends on the real clock.
import { apiTime, formatApiDate, formatApiDateTime, formatEtaWindow, parseApiDate } from "../../lib/datetime.ts";
import { expiryShortTag, expiryTag } from "../../lib/expiry.ts";
import { availableProduct, availableProducts, nextProductExpiry } from "../../lib/product-availability.ts";
import { pickupCountdown as buyerCountdown } from "../../features/orders/pickup-countdown.ts";
import { pickupCountdown as sellerCountdown } from "../../apps/seller/src/features/orders/pickup-countdown.ts";

const Z = (s) => Date.parse(s); // an unambiguous instant (explicit Z) used as the expected value
const out = {};

// A / B / C / invalid / date-only
out.sameInstant = [apiTime("2026-10-20T10:00:00"), apiTime("2026-10-20T10:00:00Z"), apiTime("2026-10-20T17:00:00+07:00"), apiTime("2026-10-20T05:00:00-05:00"), apiTime("2026-10-20T10:00:00.0000000"), apiTime("2026-10-20T17:00:00+0700")];
out.invalid = [apiTime(null), apiTime(undefined), apiTime(""), apiTime("   "), apiTime("not a date"), apiTime(12), apiTime({})].map((n) => (Number.isNaN(n) ? "NaN" : n));
out.dateOnlyUntouched = parseApiDate("2026-10-20").getTime() === new Date("2026-10-20").getTime() && parseApiDate("2026-10-20").toISOString() === "2026-10-20T00:00:00.000Z";
out.dateObject = apiTime(new Date(Z("2026-10-20T10:00:00Z")));

// D / E / L: expiry state against a fixed "now"
const now = Z("2026-10-20T09:00:00Z");
out.expiry = {
  plusOneHourNaked: expiryTag("2026-10-20T10:00:00", now),
  plusOneHourZ: expiryTag("2026-10-20T10:00:00Z", now),
  plusOneHourOffset: expiryTag("2026-10-20T17:00:00+07:00", now),
  shortPlusOneHour: expiryShortTag("2026-10-20T10:00:00", now),
  minusOneSecond: expiryTag("2026-10-20T08:59:59", now).tone,
  exactlyNow: expiryTag("2026-10-20T09:00:00", now).tone,
  sixHoursLeft: expiryTag("2026-10-20T15:00:00", now).tone,
  beforeUtcMidnight: expiryTag("2026-10-21T00:00:00", Z("2026-10-20T23:59:59Z")).tone,
  atUtcMidnight: expiryTag("2026-10-21T00:00:00", Z("2026-10-21T00:00:00Z")).tone,
};

// F: product availability
const lot = (id, expiry) => ({ id, expiry, price: 10, stock: 1, discount: 10 });
const product = (lots) => ({ id: 1, name: "Food", lots, price: 10, discount: 10 });
const naked = product([lot(1, "2026-10-20T10:00:00")]);
out.availability = {
  oneHourBefore: availableProducts([naked], now).length,
  sixHoursBefore: availableProducts([naked], Z("2026-10-20T04:00:00Z")).length,
  atExpiry: availableProducts([naked], Z("2026-10-20T10:00:00Z")).length,
  oneSecondAfter: availableProducts([naked], Z("2026-10-20T10:00:01Z")).length,
  offsetLot: availableProduct(product([lot(1, "2026-10-20T17:00:00+07:00")]), now) !== null,
  next: nextProductExpiry([naked], now) === Z("2026-10-20T10:00:00Z"),
};

// G / H: pickup countdown. appointment 02:00Z (= 09:00 in Vietnam), deadline 2026-10-22T00:15:40Z. Date.now is pinned.
const realNow = Date.now;
const at = (iso) => { Date.now = () => Z(iso); };
const start = "2026-10-20T02:00:00";
const deadline = "2026-10-22T00:15:40";
const run = (fn, iso, status = "CONFIRMED") => { at(iso); return fn(start, deadline, status); };
out.pickup = {};
for (const [name, fn] of [["buyer", buyerCountdown], ["seller", sellerCountdown]]) {
  out.pickup[name] = {
    beforeAppointment: run(fn, "2026-10-19T20:00:00Z"),            // 6 h before the appointment
    afterAppointmentBeforeDeadline: run(fn, "2026-10-21T00:00:00Z"),
    justBeforeDeadline: run(fn, "2026-10-22T00:15:39Z"),
    justAfterDeadline: run(fn, "2026-10-22T00:15:41Z"),
    // the old bug: in Vietnam the naked deadline read as local made this "overdue" 7 h early
    sevenHoursBeforeDeadline: run(fn, "2026-10-21T17:15:40Z"),
    pendingNever: run(fn, "2026-10-21T00:00:00Z", "PENDING_PAYMENT"),
  };
}
Date.now = realNow;

// P2 display: the TEXT is allowed to differ by zone (02:00Z is 09:00 in Vietnam), the instant behind it is not. A date-only value never moves.
const opts = { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" };
out.display = {
  naked: formatApiDateTime("2026-10-20T02:00:00", opts),
  z: formatApiDateTime("2026-10-20T02:00:00Z", opts),
  offset: formatApiDateTime("2026-10-20T09:00:00+07:00", opts),
  nakedFraction: formatApiDateTime("2026-10-20T02:00:00.0000000", opts),
  instantDay: formatApiDate("2026-10-20T02:00:00"),
  dateOnly: formatApiDate("2026-10-20"),
  dateOnlyBoundary: formatApiDate("2026-01-01"),
  invalid: [formatApiDateTime(null), formatApiDateTime(undefined), formatApiDateTime(""), formatApiDateTime("garbage"), formatApiDate(12), formatApiDate(null, undefined, "—"), formatApiDateTime({}, undefined, "—")],
  naiveLocalReading: new Date("2026-10-20").toLocaleDateString("vi-VN"), // what a plain new Date(dateOnly) would show: NOT used by the app
};
// Estimated delivery window: naked UTC and explicit Z are the same instant; the shown day follows the viewer's zone.
out.eta = {
  naked: formatEtaWindow("2026-10-20T20:00:00", "2026-10-22T20:00:00"),
  explicitZ: formatEtaWindow("2026-10-20T20:00:00Z", "2026-10-22T20:00:00Z"),
  sameDay: formatEtaWindow("2026-10-20T01:00:00", "2026-10-20T03:00:00"),
  missing: formatEtaWindow(null, null),
  express: formatEtaWindow("2026-10-20T13:16:00", "2026-10-20T17:16:00"),
  expressMidnight: formatEtaWindow("2026-10-20T13:16:00", "2026-10-20T17:16:00Z"),
  expressOvernight: formatEtaWindow("2026-10-20T16:00:00", "2026-10-20T20:00:00"),
};
console.log(JSON.stringify(out));
