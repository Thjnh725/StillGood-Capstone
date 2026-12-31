"use client";
import { useEffect, useState } from "react";
import { apiTime, str } from "../../lib/api";

/** Re-renders the caller every `ms`, so a countdown computed from Date.now() keeps ticking. */
export function useLiveTick(ms = 30_000) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

export function durationLabel(ms: number) {
  const totalMinutes = Math.max(1, Math.round(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days} ngày${hours > 0 ? ` ${hours} giờ` : ""}`;
  if (hours > 0) return `${hours} giờ${minutes > 0 ? ` ${minutes} phút` : ""}`;
  return `${minutes} phút`;
}

export type PickupCountdown = { tone: "info" | "warn" | "bad"; text: string };

/**
 * 3-state countdown to a store-pickup appointment: before the window (counts
 * down to the appointment time), inside it (counts down to the deadline), or
 * overdue. Returns null when there's nothing to count down to: not a pickup
 * order, no slot booked, the order is already finished/cancelled, or the
 * store hasn't confirmed it yet (the slot isn't guaranteed until then).
 */
export function pickupCountdown(
  startIso: string,
  deadlineIso: string,
  status: string,
): PickupCountdown | null {
  if (["PENDING_PAYMENT", "PENDING_CONFIRMATION", "COMPLETED", "CANCELLED"].includes(status)) return null;
  if (!startIso || !deadlineIso) return null;
  const now = Date.now();
  // UTC timestamps without a zone mark: apiTime reads them as UTC (not as the browser's local time).
  const start = apiTime(startIso);
  const deadline = apiTime(deadlineIso);
  if (now < start) return { tone: "info", text: `Lấy hàng sau ${durationLabel(start - now)}` };
  if (now < deadline) return { tone: "warn", text: `Còn ${durationLabel(deadline - now)} để lấy hàng` };
  return { tone: "bad", text: "Quá thời gian nhận hàng — đơn sẽ được hủy" };
}

export function pickupCountdownFrom(o: Record<string, unknown>, status: string): PickupCountdown | null {
  return pickupCountdown(str(o.thoiGianNhanDuKien), str(o.hanNhan), status);
}
