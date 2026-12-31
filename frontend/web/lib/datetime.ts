// TIME CONVENTION OF THE API (one place to read it, and the only place that interprets it).
//
// The backend stores and computes every timestamp in UTC. The API sends them as a bare string with no zone mark, e.g.
// "2026-10-20T00:44:00": the server reads the column back as a DateTime of unspecified kind and writes no "Z". A few
// values do carry one ("…Z": a freshly created entity, the login expiry), so a field can be either.
//
// `new Date("2026-10-20T00:44:00")` reads a string WITHOUT a zone as LOCAL time. In Vietnam that put every expiry,
// pickup deadline and promotion 7 hours early. So: a timestamp with an explicit zone ("Z", "+07:00", "-05:00") is
// parsed as it is; one without is, by the current API contract, UTC.
//
// Instants only. A date-only value ("2026-10-20": DateOnly, ngayNhan, a business day) is NOT an instant and is
// returned untouched, with the platform's own parsing; never run a business date through this to "fix" its zone.

const ZONE = /T[^Z+-]*(Z|[+-]\d{2}(:?\d{2})?)$/i;

/** A Date for an API timestamp. An invalid/empty/non-string value gives an Invalid Date (getTime() is NaN), never a throw. */
export function parseApiDate(value: unknown): Date {
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof value !== "string") return new Date(NaN);
  const text = value.trim();
  if (!text) return new Date(NaN);
  if (!/T/i.test(text)) return new Date(text); // date-only: not an instant, leave it alone
  return new Date(ZONE.test(text) ? text : `${text}Z`);
}

/** Milliseconds since the epoch for an API timestamp, or NaN when it is missing or invalid. */
export function apiTime(value: unknown): number {
  return parseApiDate(value).getTime();
}

// ---- display. Always built on parseApiDate: the instant is read once, then shown in the viewer's own time zone.
// The text differs between time zones (02:00Z is 09:00 in Vietnam); the instant it stands for does not.
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// A calendar date ("2026-10-20", DateOnly) is a day, not an instant: it must read the same everywhere, so it is shown in UTC
// (its own zone) and never shifted to the viewer's (New York would otherwise show 19/10).
const zoneFor = (value: unknown, options?: Intl.DateTimeFormatOptions): Intl.DateTimeFormatOptions | undefined =>
  typeof value === "string" && DATE_ONLY.test(value.trim()) ? { ...options, timeZone: "UTC" } : options;

/** "20/10/2026, 09:00:00" (vi-VN) for an API timestamp, in the viewer's time zone. `fallback` when missing or invalid. */
export function formatApiDateTime(value: unknown, options?: Intl.DateTimeFormatOptions, fallback = ""): string {
  const date = parseApiDate(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toLocaleString("vi-VN", zoneFor(value, options));
}

/** "20/10/2026" (vi-VN) for an API timestamp, in the viewer's time zone; a date-only value keeps its own day. */
export function formatApiDate(value: unknown, options?: Intl.DateTimeFormatOptions, fallback = ""): string {
  const date = parseApiDate(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toLocaleDateString("vi-VN", zoneFor(value, options));
}

/**
 * Estimated delivery window for display. A window of a day or more reads as days ("21/10 – 22/10"); a shorter one
 * (express) reads with times, because "20/10 – 21/10" would suggest one to two days for a 4-hour window:
 * "20/10, 20:16 – 23:16" or, across midnight, "20/10 20:16 – 21/10 00:16". "" when missing.
 */
export function formatEtaWindow(from: unknown, to: unknown): string {
  // vi-VN renders day+month alone as "20-10", so take the full "20/10/2026" and drop the year.
  const day = (v: unknown) => formatApiDate(v).replace(/\/\d{4}$/, "");
  const time = (v: unknown) => formatApiDateTime(v, { hour: "2-digit", minute: "2-digit", hour12: false });
  const a = day(from);
  const b = day(to);
  if (!a) return b;
  if (!b) return a;
  const span = apiTime(to) - apiTime(from);
  if (span > 0 && span < 24 * 3600e3) {
    return a === b ? `${a}, ${time(from)} – ${time(to)}` : `${a} ${time(from)} – ${b} ${time(to)}`;
  }
  return a === b ? a : `${a} – ${b}`;
}
