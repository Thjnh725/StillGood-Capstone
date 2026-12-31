// Explicit Vietnam wall-clock time from a label, never a date-only inference.
export function labelDateTimeToUtc(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return '';
  const date = new Date(`${value}:00+07:00`);
  if (!Number.isFinite(date.getTime())) return '';
  const roundtrip = new Date(date.getTime() + 7 * 3600_000).toISOString().slice(0, 16);
  return roundtrip === value ? date.toISOString() : '';
}
