"use client";
import { label } from "../../lib/api";

const BAD = [
  "CANCELLED",
  "EXPIRED",
  "REJECTED",
  "FAILED",
  "SOLD_OUT",
  "UNPAID",
  "DELIVERY_FAILED",
  "REQUIRES_UPDATE",
];
const PENDING = [
  "PENDING",
  "PENDING_PAYMENT",
  "PENDING_CONFIRMATION",
  "WAITING_ASSIGNMENT",
  "PREPARING",
  "READY_FOR_PICKUP",
  "READY_FOR_DELIVERY",
  "SHIPPING",
  "RETURN_PENDING",
  "RETURNING",
  "RESCHEDULED",
  "OUT_FOR_DELIVERY",
  "PICKED_UP",
  "IN_TRANSIT",
  "IN_REVIEW",
  "SUBMITTED",
  "NEEDS_EVIDENCE",
  "RESOLVING",
];

export function Status({ value }: { value: string }) {
  const tone = BAD.includes(value) ? "bad" : PENDING.includes(value) ? "pending" : "";
  return (
    <span className={`status${tone ? ` ${tone}` : ""}`}>
      {label[value] || value}
    </span>
  );
}
