import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

// API timestamps are UTC without a zone mark. Whatever zone the browser is in, the business answer (expired? still
// available? is the pickup overdue?) must be the same, because it is a statement about one instant.
const scenarios = fileURLToPath(new URL("./helpers/datetime-scenarios.mjs", import.meta.url));
const register = new URL("./helpers/register-ts-resolve.mjs", import.meta.url).href;
const ZONES = ["UTC", "Asia/Ho_Chi_Minh", "America/New_York"];

function runIn(zone) {
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--import", register, scenarios], { env: { ...process.env, TZ: zone }, encoding: "utf8" });
  assert.equal(r.status, 0, `scenario script failed in ${zone}:\n${r.stderr}`);
  return JSON.parse(r.stdout);
}
const results = Object.fromEntries(ZONES.map((z) => [z, runIn(z)]));
const NOON = Date.parse("2026-10-20T10:00:00Z");

test("the spellings of one instant are the same instant (naked UTC, Z, +07:00, -05:00, 7-digit fraction)", () => {
  for (const zone of ZONES) assert.deepEqual(results[zone].sameInstant, Array(6).fill(NOON), zone);
});
test("missing / invalid values give NaN and never throw; a Date and a date-only string are left alone", () => {
  for (const zone of ZONES) {
    assert.deepEqual(results[zone].invalid, Array(7).fill("NaN"), zone);
    assert.equal(results[zone].dateOnlyUntouched, true, zone);
    assert.equal(results[zone].dateObject, NOON, zone);
  }
});
test("expiry: +1 hour is NOT expired, -1 second is expired, in every zone (audit case: 10:00Z vs 09:00Z in Vietnam)", () => {
  for (const zone of ZONES) {
    const e = results[zone].expiry;
    for (const k of ["plusOneHourNaked", "plusOneHourZ", "plusOneHourOffset"]) {
      assert.notEqual(e[k].tone, "expired", `${zone} ${k}`);
      assert.match(e[k].text, /24 giờ/, `${zone} ${k}`);
    }
    assert.equal(e.shortPlusOneHour.text, "Còn 1 giờ", zone);
    assert.equal(e.minusOneSecond, "expired", zone);
    assert.equal(e.exactlyNow, "expired", zone);
    assert.equal(e.sixHoursLeft, "urgent", zone);
    assert.equal(e.beforeUtcMidnight, "urgent", `${zone} one second before the UTC midnight expiry`);
    assert.equal(e.atUtcMidnight, "expired", `${zone} at the UTC midnight expiry`);
  }
});
test("product availability does not hide a lot early, and hides it exactly at expiry", () => {
  for (const zone of ZONES) {
    const a = results[zone].availability;
    assert.equal(a.oneHourBefore, 1, `${zone} 1 h before`);
    assert.equal(a.sixHoursBefore, 1, `${zone} 6 h before`);
    assert.equal(a.atExpiry, 0, `${zone} at expiry`);
    assert.equal(a.oneSecondAfter, 0, `${zone} after expiry`);
    assert.equal(a.offsetLot, true, zone);
    assert.equal(a.next, true, zone);
  }
});
test("pickup countdown: not overdue before the deadline, overdue after it (buyer and seller copies agree)", () => {
  for (const zone of ZONES) {
    const p = results[zone].pickup;
    assert.deepEqual(p.buyer, p.seller, `${zone}: the two copies disagree`);
    assert.match(p.buyer.beforeAppointment.text, /^Lấy hàng sau 6 giờ/, `${zone} 6 h before the appointment`);
    assert.equal(p.buyer.afterAppointmentBeforeDeadline.tone, "warn", zone);
    assert.equal(p.buyer.justBeforeDeadline.tone, "warn", `${zone} 1 s before the deadline`);
    assert.equal(p.buyer.justAfterDeadline.tone, "bad", `${zone} 1 s after the deadline`);
    assert.equal(p.buyer.sevenHoursBeforeDeadline.tone, "warn", `${zone} 7 h before the deadline is not overdue (the old +7 bug)`);
    assert.equal(p.buyer.pendingNever, null, zone);
  }
});
test("every business result is identical in UTC, Asia/Ho_Chi_Minh and America/New_York", () => {
  // `display` is deliberately different per zone (it is text for the viewer); everything else is a business answer.
  const business = (zone) => { const { display, eta, ...rest } = results[zone]; return rest; };
  assert.deepEqual(business("Asia/Ho_Chi_Minh"), business("UTC"));
  assert.deepEqual(business("America/New_York"), business("UTC"));
});

// ---- P2 display
const INSTANT = Date.UTC(2026, 9, 20, 2, 0, 0); // 2026-10-20T02:00:00Z
const opts = { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" };
test("display: the same instant reads as the viewer's local time; naked UTC, Z and +07:00 give identical text", () => {
  for (const zone of ZONES) {
    const d = results[zone].display;
    const expected = new Intl.DateTimeFormat("vi-VN", { ...opts, timeZone: zone }).format(INSTANT);
    assert.equal(d.naked, expected, `${zone}: naked UTC`);
    assert.equal(d.z, expected, `${zone}: Z (no double conversion)`);
    assert.equal(d.offset, expected, `${zone}: +07:00 (no double conversion)`);
    assert.equal(d.nakedFraction, expected, `${zone}: 7-digit fraction`);
  }
  assert.match(results["Asia/Ho_Chi_Minh"].display.naked, /09:00/);
  assert.match(results["UTC"].display.naked, /02:00/);
  assert.match(results["America/New_York"].display.naked, /22:00/);
  assert.match(results["America/New_York"].display.naked, /19\/10\/2026/); // the previous day in New York
});
test("display: a date-only value is a calendar day and never shifts (New York would show 19/10 if it were read as an instant)", () => {
  for (const zone of ZONES) {
    assert.equal(results[zone].display.dateOnly, "20/10/2026", zone);
    assert.equal(results[zone].display.dateOnlyBoundary, "1/1/2026", zone);
  }
  assert.equal(results["America/New_York"].display.naiveLocalReading, "19/10/2026", "sentinel: the naive reading really is wrong in New York");
  assert.equal(results["Asia/Ho_Chi_Minh"].display.instantDay, "20/10/2026");
  assert.equal(results["America/New_York"].display.instantDay, "19/10/2026");
});
test("display: missing / invalid values never crash and fall back to the given text", () => {
  for (const zone of ZONES) assert.deepEqual(results[zone].display.invalid, ["", "", "", "", "", "—", "—"], zone);
});

test("estimated delivery window: naked UTC equals explicit Z; the day shown follows the viewer's zone", () => {
  for (const zone of ZONES) assert.equal(results[zone].eta.naked, results[zone].eta.explicitZ, zone);
  assert.equal(results.UTC.eta.naked, "20/10 – 22/10");
  assert.equal(results["America/New_York"].eta.naked, "20/10 – 22/10");
  assert.equal(results["Asia/Ho_Chi_Minh"].eta.naked, "21/10 – 23/10"); // 20:00Z is already the next morning in Vietnam
  // express (window < 24 h) shows times in the viewer's zone; naked UTC and Z agree
  assert.equal(results.UTC.eta.express, "20/10, 13:16 – 17:16");
  assert.equal(results["Asia/Ho_Chi_Minh"].eta.express, "20/10 20:16 – 21/10 00:16");
  assert.equal(results["America/New_York"].eta.express, "20/10, 09:16 – 13:16");
  for (const zone of ZONES) assert.equal(results[zone].eta.express, results[zone].eta.expressMidnight, zone);
  assert.equal(results["Asia/Ho_Chi_Minh"].eta.expressOvernight, "20/10 23:00 – 21/10 03:00");
  assert.equal(results.UTC.eta.sameDay, "20/10, 01:00 – 03:00"); // a 2-hour window: times, not a day range
  for (const zone of ZONES) { assert.equal(results[zone].eta.missing, "", zone); }
});
