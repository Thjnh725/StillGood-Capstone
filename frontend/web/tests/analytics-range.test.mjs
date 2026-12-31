import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analyticsRange,
  shiftDay,
  growth,
} from "../packages/shared/analytics-range.ts";
test("Vietnam day boundary and inclusive seven days", () => {
  assert.deepEqual(analyticsRange("7", new Date("2026-11-14T17:00:00Z")), {
    from: "2026-11-09",
    to: "2026-11-15",
  });
  assert.deepEqual(analyticsRange("today", new Date("2026-11-14T16:59:59Z")), {
    from: "2026-11-14",
    to: "2026-11-14",
  });
});
test("month, year, yesterday and leap boundaries", () => {
  const now = new Date("2024-03-01T00:00:00Z");
  assert.deepEqual(analyticsRange("lastMonth", now), {
    from: "2024-02-01",
    to: "2024-02-29",
  });
  assert.deepEqual(analyticsRange("yesterday", now), {
    from: "2024-02-29",
    to: "2024-02-29",
  });
  assert.deepEqual(analyticsRange("month", now), {
    from: "2024-03-01",
    to: "2024-03-01",
  });
  assert.equal(shiftDay("2026-01-01", -1), "2025-12-31");
  assert.deepEqual(analyticsRange("30", new Date("2026-11-15T00:00:00Z")), {
    from: "2026-10-17",
    to: "2026-11-15",
  });
});
test("growth zero, decline and negative base", () => {
  assert.equal(growth(0, 0), 0);
  assert.equal(growth(5, 0), null);
  assert.equal(growth(0, 10), -100);
  assert.equal(growth(15, 10), 50);
  assert.equal(growth(0, -10), 100);
});
