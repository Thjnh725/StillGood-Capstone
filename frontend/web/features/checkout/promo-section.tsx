"use client";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { BadgePercent, Check, Ticket, Truck, X } from "lucide-react";
import { Modal } from "../../components/ui/modal";
import { formatApiDate, money, num, raw, send, str, type Raw } from "../../lib/api";
import type { CartLine } from "./store-voucher";
import { voucherErrorText } from "./voucher-chips";

export interface PromoResult {
  goodsCode: string;
  goodsDiscount: number;
  shipCode: string;
  shipDiscount: number;
  /** How much of each delivered store's fee the free-shipping code covers (server computed). */
  shipByStore: Record<number, number>;
}
export const NO_PROMO: PromoResult = { goodsCode: "", goodsDiscount: 0, shipCode: "", shipDiscount: 0, shipByStore: {} };

export interface DeliveryInfo {
  maCuaHang: number;
  maDiaChi: number;
  loaiDichVu: string;
}

const isShip = (v: Raw) => str(v.loaiUuDai) === "FREESHIP";

// What the offer gives, in words, from the data the API sent (nothing is invented here).
export function benefitText(v: Raw) {
  const percent = str(v.loaiGiam) === "PHAN_TRAM";
  const value = num(v.giaTri);
  const cap = v.giamToiDa == null ? null : num(v.giamToiDa);
  if (isShip(v)) {
    if (percent && value >= 100) return cap ? `Miễn phí vận chuyển, tối đa ${money(cap)}` : "Miễn phí vận chuyển";
    if (percent) return `Giảm ${value}% phí vận chuyển${cap ? `, tối đa ${money(cap)}` : ""}`;
    return `Giảm ${money(value)} phí vận chuyển`;
  }
  if (percent) return `Giảm ${value}%${cap ? `, tối đa ${money(cap)}` : ""}`;
  return `Giảm ${money(value)}`;
}

// Marketplace-wide ("toàn sàn") codes for the whole order, kept apart from the shop vouchers inside each store block.
// Two groups, one code each: free shipping, and a discount on goods. Both are previewed through the same stacking the
// server does at checkout (shop codes first, then the platform codes), and the server fixes the fee itself, so a
// preview only counts for the exact (codes, products, quantities, shop codes, delivery) it was computed for.
export function PromoSection({
  lines,
  storeCodes,
  delivery,
  available,
  loading,
  goodsSubtotal,
  onChange,
  onPending,
}: {
  lines: CartLine[];
  storeCodes: { maCuaHang: number; ma: string }[];
  delivery: DeliveryInfo[];
  available: Raw[];
  /** The voucher list is still being fetched (it can take a moment). */
  loading: boolean;
  goodsSubtotal: number;
  onChange: (result: PromoResult) => void;
  onPending: (id: string, pending: boolean) => void;
}) {
  const [goodsCode, setGoodsCode] = useState("");
  const [shipCode, setShipCode] = useState("");
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ key: string; body: Raw } | null>(null);
  const lineKey = lines.map((l) => `${l.lotId}x${l.quantity}`).join(",");
  const shopKey = storeCodes.map((s) => `${s.maCuaHang}:${s.ma}`).join(",");
  const deliveryKey = delivery.map((d) => `${d.maCuaHang}:${d.maDiaChi}:${d.loaiDichVu}`).join(",");
  const key = `${goodsCode}|${shipCode}|${lineKey}|${shopKey}|${deliveryKey}`;
  const preview = result && result.key === key ? result.body : null;
  const checking = (!!goodsCode || !!shipCode) && !preview;

  useEffect(() => {
    onPending("promo", checking);
    return () => onPending("promo", false);
  }, [checking, onPending]);

  useEffect(() => {
    onChange(NO_PROMO);
    if (!goodsCode && !shipCode) return;
    let alive = true;
    const timer = setTimeout(() => {
      send("/api/vouchers/preview-stack", "POST", {
        maLoList: lines.map((l) => l.lotId),
        stores: storeCodes,
        delivery,
        maKhuyenMaiSan: goodsCode || null,
        maKhuyenMaiVanChuyen: shipCode || null,
      })
        .then((v) => {
          if (!alive) return;
          const body = raw(v);
          setResult({ key, body });
          const san = raw(body.san);
          const ship = raw(body.vanChuyen);
          const byStore: Record<number, number> = {};
          for (const [id, amount] of Object.entries(raw(body.giamPhiVanChuyen))) byStore[Number(id)] = num(amount);
          onChange({
            goodsCode: san.hopLe === true ? goodsCode : "",
            goodsDiscount: san.hopLe === true ? num(san.soTienGiam) : 0,
            shipCode: ship.hopLe === true ? shipCode : "",
            shipDiscount: ship.hopLe === true ? num(ship.soTienGiam) : 0,
            shipByStore: ship.hopLe === true ? byStore : {},
          });
        })
        .catch((e) => {
          if (!alive) return;
          const lyDo = voucherErrorText(e);
          setResult({ key, body: raw({ san: { hopLe: false, lyDo }, vanChuyen: { hopLe: false, lyDo } }) });
        });
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // `key` already covers everything the preview depends on; the callbacks are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const goodsPart = raw(preview?.san);
  const shipPart = raw(preview?.vanChuyen);
  const goodsOk = !!goodsCode && !checking && goodsPart.hopLe === true;
  const shipOk = !!shipCode && !checking && shipPart.hopLe === true;
  const byCode = (code: string) => available.find((v) => str(v.ma) === code);
  const nameOf = (code: string) => str(byCode(code)?.tenChuongTrinh) || code;

  return (
    <section className="panel co-promo">
      <div className="co-promo-head">
        <h2>
          <Ticket size={18} /> Mã khuyến mãi
        </h2>
        <button type="button" className="co-promo-pick" onClick={() => setOpen(true)}>
          Chọn khuyến mãi
        </button>
      </div>

      {!goodsCode && !shipCode ? (
        <p className="co-promo-empty">Chưa chọn mã khuyến mãi nào.</p>
      ) : (
        <ul className="co-promo-list">
          {shipCode && (
            <li className={shipOk ? "ok" : !checking ? "bad" : ""}>
              <Truck size={16} aria-hidden="true" />
              <span className="co-promo-text">
                <span className="co-promo-kind">Miễn phí vận chuyển</span> <small className="co-code">{shipCode}</small>
                {checking && <small className="co-promo-note">Đang kiểm tra…</small>}
                {!checking && !shipOk && <small className="co-promo-error">{str(shipPart.lyDo) || "Mã khuyến mãi không hợp lệ."}</small>}
              </span>
              {shipOk && <strong>-{money(num(shipPart.soTienGiam))}</strong>}
              <button type="button" className="co-promo-remove" onClick={() => setShipCode("")} aria-label={`Bỏ mã ${shipCode}`} title="Bỏ mã">
                <X size={16} />
              </button>
            </li>
          )}
          {goodsCode && (
            <li className={goodsOk ? "ok" : !checking ? "bad" : ""}>
              <BadgePercent size={16} aria-hidden="true" />
              <span className="co-promo-text">
                <span className="co-promo-kind">Giảm giá đơn hàng</span> <small className="co-code">{goodsCode}</small>
                {checking && <small className="co-promo-note">Đang kiểm tra…</small>}
                {!checking && !goodsOk && <small className="co-promo-error">{str(goodsPart.lyDo) || "Mã khuyến mãi không hợp lệ."}</small>}
              </span>
              {goodsOk && <strong>-{money(num(goodsPart.soTienGiam))}</strong>}
              <button type="button" className="co-promo-remove" onClick={() => setGoodsCode("")} aria-label={`Bỏ mã ${goodsCode}`} title="Bỏ mã">
                <X size={16} />
              </button>
            </li>
          )}
        </ul>
      )}
      <input type="hidden" name="maKhuyenMaiSan" value={goodsOk ? goodsCode : ""} />
      <input type="hidden" name="maKhuyenMaiVanChuyen" value={shipOk ? shipCode : ""} />

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <PromoPicker
            available={available}
            loading={loading}
            lines={lines}
            storeCodes={storeCodes}
            delivery={delivery}
            goodsSubtotal={goodsSubtotal}
            hasShippingFee={delivery.length > 0}
            initial={{ goods: goodsCode, ship: shipCode }}
            nameOf={nameOf}
            onClose={() => setOpen(false)}
            onApply={(g, s) => {
              setGoodsCode(g);
              setShipCode(s);
              setOpen(false);
            }}
          />,
          document.body,
        )}
    </section>
  );
}

function PromoPicker({
  available,
  loading,
  lines,
  storeCodes,
  delivery,
  goodsSubtotal,
  hasShippingFee,
  initial,
  nameOf,
  onClose,
  onApply,
}: {
  available: Raw[];
  loading: boolean;
  lines: CartLine[];
  storeCodes: { maCuaHang: number; ma: string }[];
  delivery: DeliveryInfo[];
  goodsSubtotal: number;
  hasShippingFee: boolean;
  initial: { goods: string; ship: string };
  nameOf: (code: string) => string;
  onClose: () => void;
  onApply: (goods: string, ship: string) => void;
}) {
  // One code per group: free shipping, and a discount on goods.
  const [goods, setGoods] = useState(initial.goods);
  const [ship, setShip] = useState(initial.ship);
  const [input, setInput] = useState("");
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const shipList = useMemo(() => available.filter(isShip), [available]);
  const goodsList = useMemo(() => available.filter((v) => !isShip(v)), [available]);

  // Why a code cannot be picked right now, from the data already on screen. The server decides for real.
  function blocked(v: Raw): string {
    const min = num(v.donToiThieu);
    if (v.duDieuKien !== true || goodsSubtotal < min) return `Cần mua thêm ${money(Math.max(0, min - goodsSubtotal))} để dùng mã này`;
    if (isShip(v) && !hasShippingFee) return "Chọn giao tận nơi và địa chỉ nhận hàng để dùng mã này";
    return "";
  }

  async function applyTyped() {
    const code = input.trim().toUpperCase();
    if (!code) return;
    setMessage("");
    const found = available.find((v) => str(v.ma) === code);
    // A code in the list goes to its own group. One that is not listed is not usable (unknown, ended, used up…):
    // ask the server so the buyer reads the real reason.
    const asShip = found ? isShip(found) : false;
    setChecking(true);
    try {
      const body = raw(
        await send("/api/vouchers/preview-stack", "POST", {
          maLoList: lines.map((l) => l.lotId),
          stores: storeCodes,
          delivery,
          ...(asShip ? { maKhuyenMaiVanChuyen: code } : { maKhuyenMaiSan: code }),
        }),
      );
      const part = raw(asShip ? body.vanChuyen : body.san);
      if (part.hopLe === true) {
        if (asShip) setShip(code);
        else setGoods(code);
        setInput("");
        setMessage(`Đã chọn mã ${code}. Bấm "Đồng ý" để áp dụng.`);
      } else setMessage(str(part.lyDo) || "Mã khuyến mãi không hợp lệ.");
    } catch (e) {
      setMessage(voucherErrorText(e));
    } finally {
      setChecking(false);
    }
  }

  const chosen = (goods ? 1 : 0) + (ship ? 1 : 0);
  return (
    <Modal title="Chọn khuyến mãi" onClose={onClose} wide className="promo-dialog">
      <div className="promo-picker">
        <div className="promo-manual">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void applyTyped();
              }
            }}
            placeholder="Nhập mã khuyến mãi"
            maxLength={30}
            aria-label="Nhập mã khuyến mãi"
          />
          <button type="button" className="secondary" disabled={!input.trim() || checking} onClick={() => void applyTyped()}>
            {checking ? "Đang kiểm tra…" : "Áp dụng"}
          </button>
        </div>
        {message && (
          <p className={`promo-message${message.startsWith("Đã chọn") ? " ok" : ""}`} role="status">
            {message}
          </p>
        )}

        <div className="promo-scroll">
          <PromoGroup
            title="Miễn phí vận chuyển"
            hint="Chọn 1 mã"
            icon={<Truck size={16} />}
            items={shipList}
            loading={loading}
            selected={ship}
            blocked={blocked}
            onPick={(code) => setShip((cur) => (cur === code ? "" : code))}
            empty="Hiện chưa có mã miễn phí vận chuyển."
          />
          <PromoGroup
            title="Mã giảm giá toàn sàn"
            hint="Chọn 1 mã"
            icon={<BadgePercent size={16} />}
            items={goodsList}
            loading={loading}
            selected={goods}
            blocked={blocked}
            onPick={(code) => setGoods((cur) => (cur === code ? "" : code))}
            empty="Hiện chưa có mã giảm giá toàn sàn."
          />
        </div>

        <div className="promo-foot">
          <span className="promo-chosen" role="status">
            {chosen ? (
              <>
                <Check size={14} /> Đã chọn {chosen} mã
                {ship && <small> · {nameOf(ship)}</small>}
                {goods && <small> · {nameOf(goods)}</small>}
              </>
            ) : (
              "Chưa chọn mã nào"
            )}
          </span>
          <div className="promo-foot-actions">
            <button type="button" className="secondary" onClick={onClose}>
              Hủy
            </button>
            <button type="button" className="primary" disabled={checking} onClick={() => onApply(goods, ship)}>
              Đồng ý
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function PromoGroup({
  title,
  hint,
  icon,
  items,
  loading,
  selected,
  blocked,
  onPick,
  empty,
}: {
  title: string;
  hint: string;
  icon: React.ReactNode;
  items: Raw[];
  loading: boolean;
  selected: string;
  blocked: (v: Raw) => string;
  onPick: (code: string) => void;
  empty: string;
}) {
  // Usable codes first, so the ones the buyer can take are not buried under the locked ones.
  const ordered = [...items].sort((a, b) => Number(blocked(a) !== "") - Number(blocked(b) !== ""));
  return (
    <div className="promo-group" role="radiogroup" aria-label={title}>
      <h3>
        {icon} {title} <small>{hint}</small>
      </h3>
      {!ordered.length && <p className="promo-none">{loading ? "Đang tải danh sách mã…" : empty}</p>}
      {ordered.map((v) => {
        const code = str(v.ma);
        const reason = blocked(v);
        const min = num(v.donToiThieu);
        const ship = isShip(v);
        return (
          <button
            type="button"
            key={num(v.maKhuyenMai)}
            role="radio"
            aria-checked={selected === code}
            disabled={!!reason}
            className={`promo-card${selected === code ? " selected" : ""}${reason ? " locked" : ""}`}
            onClick={() => onPick(code)}
          >
            <span className="promo-body">
              <span className="promo-title">{str(v.tenChuongTrinh) || code}</span>
              <span className="promo-benefit">{benefitText(v)}</span>
              <span className="promo-meta">
                {min > 0 ? `Đơn tối thiểu ${money(min)}` : "Không yêu cầu đơn tối thiểu"}
                {v.hieuLucDen ? ` · HSD ${formatApiDate(v.hieuLucDen)}` : ""}
              </span>
              {ship && <span className="promo-meta">Áp dụng cho đơn giao tận nơi</span>}
              {reason && <span className="promo-reason">{reason}</span>}
              <span className="promo-code">{code}</span>
            </span>
            <span className="promo-radio" aria-hidden="true">
              {selected === code && <Check size={14} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
