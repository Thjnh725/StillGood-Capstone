import { num, raw, type Raw } from "../../lib/api";

/** These are PriceRequest DTO names, not LoSanPham entity field names. */
export function lotPriceRequest(mode: string, amount: number, reason: string) {
  return {
    tuDong: mode === "auto",
    giaBan: mode === "price" ? amount : null,
    phanTramGiam: mode === "percent" ? amount : null,
    lyDo: reason,
  };
}

export function automaticPriceRequest(lot: Raw, enabled: boolean) {
  const current = raw(lot.price).giaBan;
  const amount = Number(current);
  if (
    !enabled &&
    (!Number.isInteger(amount) ||
      amount < 0 ||
      current == null ||
      current === "")
  )
    throw new Error(
      "Không xác định được giá hiện tại. Hãy tải lại trước khi tắt giá tự động.",
    );
  return lotPriceRequest(
    enabled ? "auto" : "price",
    amount,
    enabled
      ? "Bật giá tự động từ web"
      : "Tắt giá tự động, giữ giá hiện tại từ web",
  );
}

/** Sequential writes preserve confirmed progress if a later lot fails. No-op modes keep their price history. */
export async function applyAutomaticPriceBatch(
  lots: Raw[],
  enabled: boolean,
  update: (
    id: number,
    body: ReturnType<typeof automaticPriceRequest>,
  ) => Promise<unknown>,
  onApplied: (id: number) => void,
) {
  for (const lot of lots) {
    if (lot.tuDongDieuChinhGia !== enabled)
      await update(num(lot.maLo), automaticPriceRequest(lot, enabled));
    onApplied(num(lot.maLo));
  }
}
