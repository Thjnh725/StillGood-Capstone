"use client";
import { useEffect, useState } from "react";
import { Tag } from "lucide-react";
import { money, num, raw, send, str, type Raw } from "../../lib/api";
import { VoucherChips, voucherErrorText } from "./voucher-chips";

export interface CartLine {
  lotId: number;
  quantity: number;
}

// Voucher of one store only: the buyer can apply a different code per store.
//
// A preview is only ever shown for the exact (code, products, quantities) it was computed for. The moment any
// of those change the old discount is dropped from the order total and the checkout is held back (onPending)
// until the new answer arrives, so a stale discount can never be paid for.
export function StoreVoucher({
  storeId,
  lines,
  available,
  onChange,
  onPending,
}: {
  storeId: number;
  lines: CartLine[];
  available: Raw[];
  onChange: (storeId: number, code: string, discount: number) => void;
  onPending: (id: string, pending: boolean) => void;
}) {
  const [input, setInput] = useState("");
  const [code, setCode] = useState("");
  const [result, setResult] = useState<{ key: string; body: Raw } | null>(null);
  const lineKey = lines.map((l) => `${l.lotId}x${l.quantity}`).join(",");
  const key = `${code}|${lineKey}`;
  const preview = result && result.key === key ? result.body : null;
  const checking = !!code && !preview;

  useEffect(() => {
    onPending(`shop-${storeId}`, checking);
    return () => onPending(`shop-${storeId}`, false);
  }, [checking, storeId, onPending]);

  useEffect(() => {
    // Whatever was applied belongs to the previous inputs: take it off until this key is answered.
    onChange(storeId, "", 0);
    if (!code) return;
    let alive = true;
    const timer = setTimeout(() => {
      send("/api/vouchers/preview", "POST", { ma: code, maLoList: lines.map((l) => l.lotId), maCuaHang: storeId })
        .then((v) => {
          if (!alive) return;
          const body = raw(v);
          setResult({ key, body });
          if (body.hopLe === true) onChange(storeId, code, num(body.soTienGiam));
        })
        .catch((e) => {
          if (!alive) return;
          setResult({ key, body: raw({ hopLe: false, lyDo: voucherErrorText(e), soTienGiam: 0 }) });
        });
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // `key` already covers code + lines; the callbacks are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, storeId]);

  const ok = !checking && !!code && preview?.hopLe === true;
  return (
    <div className="co-voucher">
      <h4>
        <Tag size={14} /> Voucher của Shop
      </h4>
      <VoucherChips
        available={available}
        selected={code}
        onPick={(ma) => {
          setInput(ma);
          setCode(ma);
        }}
      />
      <div className="co-voucher-input">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value.toUpperCase())}
          placeholder="Nhập mã của shop"
          maxLength={30}
          aria-label="Mã khuyến mãi của cửa hàng"
        />
        <button type="button" className="secondary" disabled={!input.trim() || checking || input.trim() === code} onClick={() => setCode(input.trim())}>
          {checking ? "Đang kiểm tra…" : "Áp dụng"}
        </button>
        {code && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setInput("");
              setCode("");
              setResult(null);
            }}
          >
            Bỏ mã
          </button>
        )}
      </div>
      {ok && (
        <p className="co-voucher-ok" role="status">
          <strong>✓ Giảm {money(num(preview?.soTienGiam))}</strong>
        </p>
      )}
      {!checking && code && preview && preview.hopLe !== true && (
        <p className="warning" role="alert">
          {str(preview.lyDo) || "Mã khuyến mãi không hợp lệ."}
        </p>
      )}
      <input type="hidden" name={`maKhuyenMai-${storeId}`} value={ok ? code : ""} />
    </div>
  );
}
