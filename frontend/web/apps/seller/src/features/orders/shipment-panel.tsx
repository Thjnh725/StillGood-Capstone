"use client";
import {
  AlertTriangle,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  PackageCheck,
  Phone,
  RotateCcw,
  Truck,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { accessToken, apiBase, list, money, num, raw, request, str, type Raw, formatApiDateTime } from "../../lib/api";

/** Delivery of an order on the shipper workflow, as the buyer and the shop see it. The server decides what may
 * happen next; this panel only shows what it reports and sends the shop's single action (confirm the return). */

const MAX_ATTEMPTS = 3;

const SHIPMENT_LABEL: Record<string, string> = {
  WAITING_ASSIGNMENT: "Cửa hàng đang chuẩn bị hàng",
  READY_FOR_PICKUP: "Chờ shipper đến lấy hàng",
  ASSIGNED: "Shipper đã nhận đơn",
  PICKED_UP: "Shipper đã lấy hàng",
  IN_TRANSIT: "Đang vận chuyển",
  OUT_FOR_DELIVERY: "Đang giao đến bạn",
  DELIVERED: "Đã giao thành công",
  DELIVERY_FAILED: "Giao chưa thành công",
  RESCHEDULED: "Sẽ giao lại",
  RETURNING: "Đang hoàn hàng về cửa hàng",
  RETURNED: "Đã hoàn hàng về cửa hàng",
  CANCELLED: "Vận đơn đã hủy",
};

type Role = "buyer" | "seller";

// Estimated and rescheduled times read to the minute: seconds are noise for a delivery window.
const ETA_FORMAT: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" };

function headline(s: Raw, role: Role): { title: string; detail: string; tone: "info" | "ok" | "warn" | "bad" } {
  const status = str(s.trangThai);
  const shipper = str(raw(s.shipper).hoTen) || "Shipper";
  const hen = s.thoiGianHenGiaoLai
    ? formatApiDateTime(s.thoiGianHenGiaoLai, { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })
    : "";
  const reason = str(s.lyDoGiaoThatBai);
  const buyer = role === "buyer";
  switch (status) {
    case "WAITING_ASSIGNMENT":
      return { title: SHIPMENT_LABEL[status], detail: buyer ? "Cửa hàng sẽ báo khi hàng sẵn sàng để giao." : "Hãy chuẩn bị đơn hàng. Khi hoàn tất, xác nhận sẵn sàng để đơn vị vận chuyển nhận hàng.", tone: "info" };
    case "READY_FOR_PICKUP":
      return { title: SHIPMENT_LABEL[status], detail: buyer ? "Đơn đã đóng gói xong, đang chờ shipper nhận." : "Hàng đã sẵn sàng. Shipper của đơn vị vận chuyển sẽ nhận đơn và đến lấy hàng.", tone: "info" };
    case "ASSIGNED":
      return { title: `${shipper} sẽ đến lấy hàng`, detail: buyer ? "Shipper đã nhận đơn và đang đến cửa hàng." : "Vui lòng giao hàng cho shipper khi họ đến cửa hàng.", tone: "info" };
    case "PICKED_UP":
    case "IN_TRANSIT":
      return { title: "Hàng đang trên đường vận chuyển", detail: `${shipper} đã lấy hàng.`, tone: "info" };
    case "OUT_FOR_DELIVERY":
      return { title: buyer ? "Shipper đang giao hàng đến bạn" : "Shipper đang giao hàng cho khách", detail: buyer ? "Vui lòng giữ điện thoại để nhận cuộc gọi." : "Đơn sẽ tự hoàn tất khi shipper giao thành công kèm ảnh bằng chứng.", tone: "info" };
    case "DELIVERED":
      return { title: "Đã giao thành công", detail: buyer ? "Cảm ơn bạn đã mua hàng tại StillGood." : "Đơn đã hoàn tất, doanh thu được ghi vào số dư tạm giữ.", tone: "ok" };
    case "DELIVERY_FAILED":
      return { title: "Giao hàng chưa thành công", detail: reason ? `Lý do: ${reason}. Đang xử lý bước tiếp theo.` : "Đang xử lý bước tiếp theo.", tone: "warn" };
    case "RESCHEDULED":
      return { title: hen ? `Sẽ giao lại lúc ${hen}` : "Sẽ giao lại", detail: reason ? `Lần giao trước chưa thành công: ${reason}.` : "", tone: "warn" };
    case "RETURNING":
      return {
        title: buyer
          ? "Đơn hàng đang được hoàn về cửa hàng."
          : str(s.thoiGianHoanVe) ? "Hàng hoàn đã về cửa hàng" : "Hàng đang được hoàn về cửa hàng.",
        detail: buyer
          ? `${reason ? `${reason}. ` : ""}${s.returnRefundPending ? "Đơn đã thanh toán trước: việc hoàn tiền sẽ được xử lý riêng, chưa có khoản hoàn nào được thực hiện." : "Đơn thanh toán khi nhận hàng nên bạn chưa bị trừ tiền."}`
          : str(s.thoiGianHoanVe) ? "Cần kiểm tra hàng hoàn rồi xác nhận đã nhận lại." : "Shipper đang mang hàng về. Khi nhận lại, hãy kiểm tra hàng rồi xác nhận.",
        tone: "warn",
      };
    case "RETURNED":
      return {
        title: buyer
          ? (s.returnRefundPending ? "Đã hoàn về cửa hàng — chờ xử lý hoàn tiền" : "Đã hoàn về cửa hàng")
          : (s.returnRefundPending ? "Cần kiểm tra hàng hoàn và xử lý hoàn tiền" : "Cần kiểm tra hàng hoàn"),
        detail: buyer
          ? (s.returnRefundPending ? "Hoàn tiền chưa được thực hiện tự động; yêu cầu sẽ được xử lý riêng." : "Đơn thanh toán khi nhận hàng nên không có khoản nào cần hoàn.")
          : "Hàng hoàn không tự động được đưa lại lên bán. Hãy kiểm tra hàng; hoàn tiền (nếu có) được xử lý riêng.",
        tone: "bad",
      };
    case "CANCELLED":
      return { title: "Vận đơn đã hủy", detail: "Đơn hàng đã bị hủy.", tone: "bad" };
    default:
      return { title: SHIPMENT_LABEL[status] || status, detail: "", tone: "info" };
  }
}

const STEPS = [
  { id: "ready", text: "Sẵn sàng", states: ["READY_FOR_PICKUP"] },
  { id: "assigned", text: "Shipper nhận đơn", states: ["ASSIGNED"] },
  { id: "transit", text: "Vận chuyển", states: ["PICKED_UP", "IN_TRANSIT"] },
  { id: "delivering", text: "Đang giao", states: ["OUT_FOR_DELIVERY", "DELIVERY_FAILED", "RESCHEDULED"] },
  { id: "done", text: "Đã giao", states: ["DELIVERED"] },
];

function Steps({ status }: { status: string }) {
  if (["RETURNING", "RETURNED", "CANCELLED"].includes(status)) return null;
  const active = status === "WAITING_ASSIGNMENT" ? -1 : STEPS.findIndex((s) => s.states.includes(status));
  return (
    <ol className="ship-steps" aria-label="Tiến trình giao hàng">
      {STEPS.map((step, i) => {
        const cls = i < active || status === "DELIVERED" ? "done" : i === active ? "active" : "";
        return (
          <li key={step.id} className={cls} aria-current={i === active ? "step" : undefined}>
            <span className="ship-step-dot" aria-hidden="true">{cls === "done" ? <Check size={12} /> : i + 1}</span>
            <span>{step.text}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Attempts({ attempts }: { attempts: Raw[] }) {
  return (
    <div className="ship-attempts" role="list" aria-label={`Số lần giao: ${attempts.length}/${MAX_ATTEMPTS}`}>
      {Array.from({ length: MAX_ATTEMPTS }, (_, i) => {
        const a = attempts.find((x) => num(x.soLan) === i + 1);
        const state = !a ? "none" : str(a.ketQua) === "SUCCESS" ? "ok" : str(a.ketQua) === "FAILED" ? "bad" : "live";
        const text = !a ? "chưa giao" : state === "ok" ? "thành công" : state === "bad" ? `thất bại${str(a.lyDo) ? ` — ${str(a.lyDo)}` : ""}` : "đang giao";
        return (
          <span key={i} role="listitem" className={`ship-attempt ${state}`} title={`Lần ${i + 1}: ${text}`} aria-label={`Lần ${i + 1}: ${text}`}>
            {state === "ok" ? <Check size={13} /> : state === "bad" ? <X size={13} /> : i + 1}
          </span>
        );
      })}
    </div>
  );
}

/** A proof photo. The file is protected, so it is fetched with the user's token and shown from a blob. */
function ProofThumb({ id, onOpen }: { id: number; onOpen: (url: string) => void }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let objectUrl = "";
    fetch(`${apiBase()}/api/shipping/proofs/${id}`, { headers: { Authorization: `Bearer ${accessToken() ?? ""}` } })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(b);
        setUrl(objectUrl);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  if (failed) return <span className="ship-proof-missing small">Không tải được ảnh</span>;
  if (!url) return <span className="ship-proof-loading" aria-label="Đang tải ảnh" />;
  return (
    <button type="button" className="ship-proof-thumb" onClick={() => onOpen(url)} aria-label="Xem ảnh giao hàng">
      <img src={url} alt="Ảnh bằng chứng giao hàng" />
    </button>
  );
}

function ProofViewer({ url, onClose }: { url: string; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        e.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div className="ship-viewer" role="dialog" aria-modal="true" aria-label="Ảnh giao hàng" onClick={onClose}>
      <button ref={closeRef} type="button" className="ship-viewer-close" onClick={onClose} aria-label="Đóng ảnh">
        <X size={20} />
      </button>
      <img src={url} alt="Ảnh bằng chứng giao hàng, phóng to" onClick={(e) => e.stopPropagation()} />
    </div>
  );
}

const SERVICE: Record<string, string> = { STANDARD: "Giao tiêu chuẩn", EXPRESS: "Giao hỏa tốc" };

/** What the parcel is, read-only: only the fields that really have data. The carrier was chosen by the system at
 * checkout and the fee was fixed then, so nothing here is editable. */
function ShipmentInfo({ shipment, carrierName, weightGram }: { shipment: Raw; carrierName?: string; weightGram?: number }) {
  const rows: [string, string][] = [];
  const carrier = carrierName || (num(shipment.maDVVC) ? `Đơn vị #${num(shipment.maDVVC)}` : "");
  if (carrier) rows.push(["Đơn vị vận chuyển", carrier]);
  if (str(shipment.maVanDon)) rows.push(["Mã vận đơn", str(shipment.maVanDon)]);
  if (SERVICE[str(shipment.loaiDichVu)]) rows.push(["Dịch vụ", SERVICE[str(shipment.loaiDichVu)]]);
  if (weightGram && weightGram > 0) rows.push(["Khối lượng", `${new Intl.NumberFormat("vi-VN").format(weightGram)} g`]);
  if (num(shipment.phiVanChuyen) > 0) rows.push(["Phí vận chuyển", money(num(shipment.phiVanChuyen))]);
  if (!rows.length) return null;
  return (
    <dl className="ship-info" aria-label="Thông tin vận chuyển">
      {rows.map(([k, v]) => (
        <div className="ship-info-item" key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ShipmentPanel({ orderId, role, onChanged, carrierName, weightGram }: { orderId: number; role: Role; onChanged?: () => void; carrierName?: string; weightGram?: number }) {
  const [shipment, setShipment] = useState<Raw | null>(null);
  const [tracking, setTracking] = useState<Raw[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const orderStatus = useRef("");
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  const load = useCallback(async () => {
    try {
      const [s, t] = await Promise.all([request(`/api/shipping/orders/${orderId}/shipment`), request(`/api/shipping/orders/${orderId}/tracking`)]);
      const next = str(raw(s).trangThaiDon);
      if (orderStatus.current && orderStatus.current !== next) onChangedRef.current?.();
      orderStatus.current = next;
      setShipment(raw(s));
      setTracking(list(t));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được thông tin vận chuyển.");
    } finally {
      setLoading(false);
    }
  }, [orderId]);
  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, 20000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function confirmReturn() {
    setBusy(true);
    try {
      await request(`/api/shipping/orders/${orderId}/return/confirm`, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } });
      setConfirming(false);
      await load();
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xác nhận được.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="ship-panel ship-skeleton" aria-busy="true" aria-label="Đang tải thông tin vận chuyển" />;
  if (error && !shipment)
    return (
      <div className="ship-panel" role="alert">
        <p className="warning">{error}</p>
        <button type="button" className="secondary" onClick={() => { setLoading(true); load(); }}>Thử lại</button>
      </div>
    );
  if (!shipment) return null;

  const status = str(shipment.trangThai);
  const h = headline(shipment, role);
  const Icon = status === "DELIVERED" ? CheckCircle2 : ["DELIVERY_FAILED", "RESCHEDULED"].includes(status) ? AlertTriangle : ["RETURNING", "RETURNED"].includes(status) ? RotateCcw : Truck;
  const shipper = raw(shipment.shipper);
  const attempts = list(shipment.attempts);
  const proofs = list(shipment.proofs);
  const cod = num(shipment.soTienCOD);
  const entries = [...tracking].reverse();
  const shown = expanded ? entries : entries.slice(0, 4);
  return (
    <div className="ship-panel">
      <ShipmentInfo shipment={shipment} carrierName={carrierName} weightGram={weightGram} />
      <div className={`ship-headline ${h.tone}`} role="status">
        <span className="ship-headline-icon" aria-hidden="true"><Icon size={20} /></span>
        <div>
          <strong>{h.title}</strong>
          {h.detail && <p>{h.detail}</p>}
        </div>
      </div>
      <Steps status={status} />
      <dl className="ship-facts">
        {!!shipper.hoTen && (
          <>
            <dt>Shipper</dt>
            <dd>
              {str(shipper.hoTen)}
              {!!shipper.sdt && (str(shipper.sdt).includes("*")
                ? <span className="ship-phone-masked"><Phone size={14} aria-hidden="true" /> {str(shipper.sdt)}</span>
                : <a className="ship-call" href={`tel:${str(shipper.sdt)}`}><Phone size={14} /> {str(shipper.sdt)}</a>)}
            </dd>
          </>
        )}
        {cod > 0 && (
          <>
            <dt>{shipment.daThuCOD ? "Đã thu tiền mặt" : role === "buyer" ? "Thanh toán khi nhận" : "Shipper thu hộ"}</dt>
            <dd>{money(shipment.daThuCOD ? num(shipment.soTienDaThu) : cod)}</dd>
          </>
        )}
        {cod === 0 && (<><dt>Thanh toán</dt><dd>Đã thanh toán trước</dd></>)}
        {!!shipment.thoiGianGiaoDuKien && !["DELIVERED", "RETURNING", "RETURNED", "CANCELLED"].includes(status) && (
          <><dt>{status === "RESCHEDULED" ? "Dự kiến ban đầu" : "Dự kiến giao đến khách"}</dt><dd className={status === "RESCHEDULED" ? "ship-eta-old" : undefined}><CalendarClock size={14} /> {formatApiDateTime(shipment.thoiGianGiaoDuKien, ETA_FORMAT)}</dd></>
        )}
        {status === "RESCHEDULED" && !!shipment.thoiGianHenGiaoLai && (
          <><dt className="ship-reschedule-label">Lịch giao lại</dt><dd className="ship-reschedule"><CalendarClock size={14} /> {formatApiDateTime(shipment.thoiGianHenGiaoLai, ETA_FORMAT)}</dd></>
        )}
        {attempts.length > 0 && (<><dt>Lần giao</dt><dd><Attempts attempts={attempts} /><span className="small"> {attempts.length}/{MAX_ATTEMPTS}</span></dd></>)}
      </dl>
      {proofs.length > 0 && status === "DELIVERED" && (
        <div className="ship-proofs">
          <h4><Camera size={15} /> Ảnh giao hàng</h4>
          <div className="ship-proof-row">
            {proofs.map((p) => <ProofThumb key={num(p.maBangChung)} id={num(p.maBangChung)} onOpen={setViewing} />)}
          </div>
        </div>
      )}
      {role === "seller" && status === "RETURNING" && (
        <div className="ship-return-box">
          <p><PackageCheck size={16} /> Khi hàng hoàn về tới cửa hàng, hãy kiểm tra rồi xác nhận. Việc hoàn tiền và đưa hàng lên bán lại sẽ được xử lý riêng, không tự động.</p>
          {!confirming ? (
            <button type="button" className="primary" onClick={() => setConfirming(true)}>Xác nhận đã nhận lại hàng hoàn</button>
          ) : (
            <div className="ship-confirm" role="group" aria-label="Xác nhận nhận lại hàng hoàn">
              <span>Bạn đã nhận lại và kiểm tra hàng hoàn?</span>
              <button type="button" className="primary" disabled={busy} onClick={confirmReturn}>{busy ? "Đang xác nhận…" : "Đã nhận lại"}</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => setConfirming(false)}>Chưa</button>
            </div>
          )}
        </div>
      )}
      {error && <p className="warning" role="alert">{error}</p>}
      {entries.length > 0 && (
        <div className="ship-history">
          <h4>Hành trình đơn hàng</h4>
          <ul>
            {shown.map((e, i) => (
              <li key={num(e.maLichSuVanChuyen)} className={i === 0 ? "latest" : ""}>
                <time>{formatApiDateTime(e.thoiGian)}</time>
                <span>{str(e.ghiChu) || SHIPMENT_LABEL[str(e.trangThai)] || str(e.trangThai)}</span>
              </li>
            ))}
          </ul>
          {entries.length > 4 && (
            <button type="button" className="text-button" onClick={() => setExpanded(!expanded)}>{expanded ? "Thu gọn" : "Xem thêm"}</button>
          )}
        </div>
      )}
      {viewing && <ProofViewer url={viewing} onClose={() => setViewing("")} />}
    </div>
  );
}
