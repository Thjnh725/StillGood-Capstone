export function shiftDay(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
export function analyticsRange(preset: string, now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const first = `${today.slice(0, 7)}-01`;
  if (preset === "yesterday")
    return { from: shiftDay(today, -1), to: shiftDay(today, -1) };
  if (preset === "month") return { from: first, to: today };
  if (preset === "lastMonth") {
    const to = shiftDay(first, -1);
    return { from: `${to.slice(0, 7)}-01`, to };
  }
  return {
    from: shiftDay(today, preset === "today" ? 0 : preset === "30" ? -29 : -6),
    to: today,
  };
}
export function growth(current: number, previous: number) {
  return previous === 0
    ? current === 0
      ? 0
      : null
    : ((current - previous) / Math.abs(previous)) * 100;
}
