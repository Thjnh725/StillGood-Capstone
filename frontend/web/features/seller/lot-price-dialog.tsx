"use client";
import { useState, type FormEvent } from "react";
import { Modal } from "../../components/ui/modal";
import { apiTime, money, num, raw, send, str, type Raw } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";

export function LotPriceDialog({ lot, product, onClose }: { lot: Raw; product: Raw; onClose: () => void }) {
  const { refreshPrivate, setNotice, setLots } = useMarketplace();
  const [mode, setMode] = useState("price");
  const [value, setValue] = useState(String(lot.giaBanThuCong ?? raw(lot.price).giaBan ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const base = num(product.giaGoc);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const amount = Number(value);
    setError("");
    if (mode !== "auto" && (!value.trim() || !Number.isFinite(amount) || amount < 0 || amount > (mode === "percent" ? 100 : base))) {
      setError(mode === "percent" ? "Phần trăm giảm phải từ 0 đến 100." : "Giá bán phải từ 0 đến giá gốc sản phẩm.");
      return;
    }
    if (mode === "price" && !Number.isInteger(amount)) {
      setError("Giá bán phải là số nguyên, không chấp nhận số thập phân.");
      return;
    }
    if (mode === "percent" && !Number.isInteger(amount)) {
      setError("Phần trăm giảm phải là số nguyên từ 0 đến 100, ví dụ 12 hoặc 15.");
      return;
    }
    if (lot.trangThai !== "ACTIVE" || !(apiTime(lot.hanSuDung) > Date.now())) {
      setError("Lô hàng đã hết hạn hoặc không còn hoạt động."); return;
    }
    setBusy(true);
    try {
      const price = raw(await send(`/api/lots/${num(lot.maLo)}/price`, "PUT", {
        tuDong: mode === "auto", giaBan: mode === "price" ? amount : null,
        phanTramGiam: mode === "percent" ? amount : null,
        lyDo: String(form.get("reason") || "").trim() || "Điều chỉnh giá từ kênh người bán",
      }));
      setLots(current => current.map(row => num(row.maLo) === num(lot.maLo) ? {
        ...row, price, tuDongDieuChinhGia: mode === "auto",
        giaBanThuCong: mode === "price" ? amount : null,
        phanTramGiamThuCong: mode === "percent" ? amount : null,
      } : row));
      setNotice(`Đã cập nhật giá lô ${str(lot.maLoCuaNguoiBan)}: ${money(num(price.giaBan))}.`);
      try { await refreshPrivate(); } catch { setNotice("Đã lưu giá thành công. Hãy làm mới để đồng bộ danh sách."); }
      onClose();
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      // Backend blocks two price changes on the same lot within 1s (keeps
      // price history unambiguous) — most likely hit right after creating
      // the lot and immediately opening this dialog to fine-tune the price.
      setError(
        message.includes("Wait a second before repricing again")
          ? "Lô hàng vừa được tạo/đổi giá. Vui lòng đợi 1 giây rồi thử lưu lại."
          : message || "Không lưu được giá.",
      );
    }
    finally { setBusy(false); }
  }
  return <Modal title="Điều chỉnh giá lô hàng" onClose={() => { if (!busy) onClose(); }}>
    <p>{str(product.tenSanPham)} · Lô {str(lot.maLoCuaNguoiBan)}</p>
    <p className="modal-intro">Giá gốc: {money(base)} · Giá hiện tại: {money(num(raw(lot.price).giaBan))}</p>
    <form onSubmit={submit}>
      <label className="field">Cách điều chỉnh<select value={mode} disabled={busy} onChange={e => {
        setMode(e.target.value); setError("");
        setValue(String(e.target.value === "percent" ? lot.phanTramGiamThuCong ?? raw(lot.price).phanTramGiam ?? 0 : lot.giaBanThuCong ?? raw(lot.price).giaBan ?? ""));
      }}><option value="price">Nhập giá bán cố định</option><option value="percent">Nhập phần trăm giảm cố định</option><option value="auto">Quay lại giá tự động</option></select></label>
      {mode !== "auto" && <label className="field">{mode === "price" ? "Giá bán (đ)" : "Giảm giá (%)"}<input type="number" required min={0} max={mode === "percent" ? 100 : base} step="1" value={value} disabled={busy} onChange={e => setValue(e.target.value)} /></label>}
      <p className="small">{mode === "auto" ? "Áp dụng lại biên độ giảm giá tự động đã thiết lập cho lô." : "Giá thủ công được ưu tiên thay cho giá tự động đến khi bạn đổi lại. Không thay đổi giá của đơn đã đặt."}</p>
      <label className="field">Lý do điều chỉnh<input name="reason" maxLength={500} disabled={busy} /></label>
      {error && <p role="alert" className="warning">{error}</p>}
      <button className="primary full" disabled={busy}>{busy ? "Đang lưu…" : "Lưu giá"}</button>
    </form>
  </Modal>;
}
