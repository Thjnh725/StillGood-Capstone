export const VOUCHER_EXPIRY_GROUPS = [
  ["TODAY", "Hết hạn hôm nay"], ["DAY1_3", "Còn 1–3 ngày"],
  ["DAY4_7", "Còn 4–7 ngày"], ["DAY8_14", "Còn 8–14 ngày"],
] as const;
export function voucherExpiryGroups(value: unknown): string[] {
  const input = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return VOUCHER_EXPIRY_GROUPS.map(([id]) => id).filter(id => input.includes(id));
}
export function voucherExpiryLabel(value: unknown) {
  const groups = voucherExpiryGroups(value);
  return groups.length ? VOUCHER_EXPIRY_GROUPS.filter(([id]) => groups.includes(id)).map(([, text]) => text).join(", ") : "Tất cả sản phẩm";
}
