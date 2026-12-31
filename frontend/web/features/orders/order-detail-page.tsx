"use client";
import { useVisibleRefresh } from "../../packages/shared/use-visible-refresh";
import { OrderDetailSkeleton } from "../../components/ui/skeleton";
import {
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  ShoppingBag,
  Store as StoreIcon,
  Truck,
  User,
  XCircle,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Empty } from "../../components/ui/empty";
import { Photo } from "../../components/ui/photo";
import { Status } from "../../components/ui/status";
import {
  label,
  list,
  money,
  num,
  type Raw,
  raw,
  request,
  str,
  formatApiDate,
  formatApiDateTime,
} from "../../lib/api";
import { ComplaintForm } from "../feedback/complaint-form";
import { focusComplaint } from "../feedback/complaint-focus";
import { OrderComplaints } from "../feedback/order-complaints";
import {
  bandLabels,
  claimButtonLabel,
  claimTag,
} from "../feedback/feedback-api";
import { useServerClock } from "../feedback/use-server-clock";
import { useMarketplace } from "../shared/marketplace-provider";
import { buyerMayAskToCancel } from "./cancel-rules";
import { pickupCountdown, useLiveTick } from "./pickup-countdown";
import { useReorder } from "./use-reorder";
import { ReorderModal } from "./reorder-dialog";
import { PickupQr } from "./pickup-qr";
import { ShipmentPanel } from "./shipment-panel";

const actionLabels: Record<string, string> = {
  CONFIRMED: "Xác nhận",
  PREPARING: "Bắt đầu chuẩn bị hàng",
  READY_FOR_PICKUP: "Xác nhận chuẩn bị xong",
  READY_FOR_DELIVERY: "Xác nhận sẵn sàng bàn giao",
  SHIPPING: "Xác nhận đã bàn giao vận chuyển",
};

function historyNote(note: string, status: string) {
  if (["PENDING_PAYMENT", "PENDING_CONFIRMATION"].includes(status)) {
    if (note === "CASH checkout")
      return "Đặt hàng · Thanh toán tiền mặt khi nhận hàng";
    if (note === "PAYOS checkout") return "Đặt hàng · Thanh toán qua payOS";
    if (note === "MOMO checkout") return "Đặt hàng · Thanh toán qua MoMo";
    if (note === "WALLET checkout")
      return "Đặt hàng · Thanh toán bằng Ví StillGood";
  }
  return note;
}

function timelineStages(pickup: boolean) {
  return [
    { id: "placed", text: "Đã đặt hàng", icon: Package, statuses: [] },
    {
      id: "process",
      text: "Đang xử lý",
      icon: ShoppingBag,
      statuses: [
        "PENDING_PAYMENT",
        "PENDING_CONFIRMATION",
        "CONFIRMED",
        "PREPARING",
      ],
    },
    {
      id: "handoff",
      text: pickup ? "Chờ lấy hàng" : "Đang giao",
      icon: Truck,
      statuses: ["READY_FOR_DELIVERY", "SHIPPING", "READY_FOR_PICKUP"],
    },
    {
      id: "done",
      text: "Hoàn thành",
      icon: CheckCircle2,
      statuses: ["COMPLETED"],
    },
  ] as const;
}

function OrderTimeline({
  status,
  pickup,
  placedAt,
  history,
}: {
  status: string;
  pickup: boolean;
  placedAt: string;
  history: Raw[];
}) {
  if (
    status === "CANCELLED" ||
    status === "RETURN_PENDING" ||
    status === "RETURNED"
  )
    return null;
  const stages = timelineStages(pickup);
  const activeIndex = stages.findIndex((s) =>
    (s.statuses as readonly string[]).includes(status),
  );
  function stageTime(i: number) {
    if (i === 0) return placedAt;
    const entry = [...history]
      .reverse()
      .find((h) =>
        (stages[i].statuses as readonly string[]).includes(str(h.trangThaiMoi)),
      );
    return entry ? str(entry.thoiGian) : "";
  }
  return (
    <div className="order-timeline">
      {stages.map((stage, i) => {
        const done = i === 0 || i < activeIndex;
        const active = i === activeIndex;
        const Icon = stage.icon;
        const time = (done || active) && stageTime(i);
        return (
          <div
            key={stage.id}
            className={
              done
                ? "timeline-step done"
                : active
                  ? "timeline-step active"
                  : "timeline-step"
            }
          >
            <span className="timeline-dot">
              <Icon size={18} />
            </span>
            <span className="timeline-text">{stage.text}</span>
            {time && (
              <small className="timeline-time">{formatApiDateTime(time)}</small>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ShipmentAssignForm({
  orderId,
  carriers,
}: {
  orderId: number;
  carriers: Raw[];
}) {
  const { busy, createShipment } = useMarketplace();
  const [carrierId, setCarrierId] = useState("");
  const [weight, setWeight] = useState("");
  return (
    <form
      className="shipment-assign-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!carrierId || !weight) return;
        createShipment(orderId, {
          maDVVC: Number(carrierId),
          trongLuongGram: Number(weight),
        });
      }}
    >
      <p className="small">
        Chọn đơn vị vận chuyển và cân nặng gói hàng để tạo vận đơn.
      </p>
      <div className="form-grid">
        <label className="field">
          Đơn vị vận chuyển
          <select
            value={carrierId}
            onChange={(e) => setCarrierId(e.target.value)}
            required
          >
            <option value="">Chọn đơn vị</option>
            {carriers.map((c) => (
              <option key={num(c.maDVVC)} value={num(c.maDVVC)}>
                {str(c.tenDVVC)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Khối lượng (gram)
          <input
            type="number"
            min={1}
            max={30000}
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            required
          />
        </label>
      </div>
      <button className="primary" disabled={busy || !carrierId || !weight}>
        {busy ? "Đang tạo…" : "Tạo vận đơn"}
      </button>
    </form>
  );
}

// Only for the rare case where the system found no carrier at checkout (none was active): the shop picks one.
// The parcel and its fee already exist, so this never creates a shipment and never changes the shipping fee,
// the buyer's total, the COD amount or the MoMo amount. The package weight is the one fixed at checkout.
function CarrierFallbackForm({
  orderId,
  carriers,
  weightGram,
}: {
  orderId: number;
  carriers: Raw[];
  weightGram: number;
}) {
  const { busy, createShipment } = useMarketplace();
  const [carrierId, setCarrierId] = useState("");
  return (
    <form
      className="shipment-assign-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!carrierId || weightGram < 1) return;
        createShipment(orderId, {
          maDVVC: Number(carrierId),
          trongLuongGram: weightGram,
        });
      }}
    >
      <p className="small" role="status">
        Hệ thống chưa tìm được đơn vị vận chuyển phù hợp. Vui lòng chọn đơn vị
        vận chuyển để tiếp tục.
      </p>
      <label className="field">
        Đơn vị vận chuyển
        <select
          value={carrierId}
          onChange={(e) => setCarrierId(e.target.value)}
          required
        >
          <option value="">Chọn đơn vị</option>
          {carriers.map((c) => (
            <option key={num(c.maDVVC)} value={num(c.maDVVC)}>
              {str(c.tenDVVC)}
            </option>
          ))}
        </select>
      </label>
      <button
        className="primary"
        disabled={busy || !carrierId || weightGram < 1}
      >
        {busy ? "Đang lưu…" : "Chọn đơn vị vận chuyển"}
      </button>
    </form>
  );
}

function DeliveryTrackingPanel({
  orderId,
  delivery,
  seller,
  onChanged,
  children,
}: {
  orderId: number;
  delivery: Raw;
  seller: boolean;
  onChanged?: () => void;
  children?: ReactNode;
}) {
  const [history, setHistory] = useState<Raw[]>([]);
  const [carriers, setCarriers] = useState<Raw[]>([]);
  useEffect(() => {
    let alive = true;
    request(`/api/shipping/orders/${orderId}/tracking`)
      .then((v) => {
        if (alive) setHistory(list(v));
      })
      .catch(() => {});
    request("/api/shipping/carriers")
      .then((v) => {
        if (alive) setCarriers(list(v));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [orderId]);
  const trangThaiVanChuyen = str(delivery.trangThaiVanChuyen);
  if (!trangThaiVanChuyen)
    return children ? (
      <div className="panel pickup-panel">{children}</div>
    ) : null;
  if (num(delivery.phienBanQuyTrinh) === 2)
    return (
      <div className="panel pickup-panel">
        {children}
        <h3 className="order-section-title">
          <Truck size={16} /> Thông tin vận chuyển
        </h3>
        {seller &&
          trangThaiVanChuyen === "WAITING_ASSIGNMENT" &&
          !num(delivery.maDVVC) && (
            <CarrierFallbackForm
              orderId={orderId}
              carriers={carriers}
              weightGram={num(delivery.trongLuongGram)}
            />
          )}
        <ShipmentPanel
          orderId={orderId}
          role={seller ? "seller" : "buyer"}
          onChanged={onChanged}
          carrierName={str(
            carriers.find((c) => num(c.maDVVC) === num(delivery.maDVVC))
              ?.tenDVVC,
          )}
          weightGram={num(delivery.trongLuongGram)}
        />
      </div>
    );
  const carrierName = str(
    carriers.find((c) => num(c.maDVVC) === num(delivery.maDVVC))?.tenDVVC,
  );
  const waitingAssignment = trangThaiVanChuyen === "WAITING_ASSIGNMENT";
  return (
    <div className="panel pickup-panel">
      {children}
      <h3 className="order-section-title">
        <Truck size={16} /> Thông tin vận chuyển
      </h3>
      <div className="form-grid">
        <p className="pickup-line">
          <Truck size={15} /> Trạng thái: <Status value={trangThaiVanChuyen} />
        </p>
        {carrierName && (
          <p className="pickup-line">
            <b>Đơn vị vận chuyển:</b> {carrierName}
          </p>
        )}
        {str(delivery.maVanDon) && (
          <p className="pickup-line">
            <b>Mã vận đơn:</b> {str(delivery.maVanDon)}
          </p>
        )}
        {num(delivery.phiVanChuyen) > 0 && (
          <p className="pickup-line">
            <b>Phí vận chuyển:</b> {money(num(delivery.phiVanChuyen))}
          </p>
        )}
      </div>
      {seller && waitingAssignment && (
        <ShipmentAssignForm orderId={orderId} carriers={carriers} />
      )}
      {!!history.length && (
        <HistoryTimeline
          entries={history.map((h) => ({
            key: num(h.maLichSuVanChuyen),
            status: str(h.trangThai),
            title: label[str(h.trangThai)] || str(h.trangThai),
            lines: [str(h.viTri), str(h.ghiChu)].filter(Boolean),
            time: formatApiDateTime(h.thoiGian),
          }))}
        />
      )}
      {children}
    </div>
  );
}

const HISTORY_ICONS: Record<string, LucideIcon> = {
  PENDING_PAYMENT: Package,
  PENDING_CONFIRMATION: Package,
  CONFIRMED: Check,
  PREPARING: ShoppingBag,
  READY_FOR_PICKUP: StoreIcon,
  READY_FOR_DELIVERY: Clock,
  WAITING_ASSIGNMENT: Clock,
  ASSIGNED: Package,
  PICKED_UP: Package,
  SHIPPING: Truck,
  IN_TRANSIT: Truck,
  COMPLETED: CheckCircle2,
  DELIVERED: CheckCircle2,
  CANCELLED: XCircle,
  FAILED: XCircle,
};

/** Shopee-style delivery timeline: newest milestone on top and highlighted;
 * every milestone gets its own status icon (not just the latest one), older
 * ones fade to muted gray. Collapses to the 4 most recent entries with a
 * "Xem thêm" toggle once a history gets long. */
function HistoryTimeline({
  entries,
}: {
  entries: {
    key: number;
    status: string;
    title: string;
    lines: string[];
    time: string;
  }[];
}) {
  const [expanded, setExpanded] = useState(false);
  const ordered = [...entries].reverse();
  const visible = expanded ? ordered : ordered.slice(0, 4);
  return (
    <div className="order-history-list">
      {visible.map((e, i) => {
        const Icon = HISTORY_ICONS[e.status] || Check;
        return (
          <div
            className={i === 0 ? "history-row latest" : "history-row"}
            key={e.key}
          >
            <span className="history-time">{e.time}</span>
            <span className="history-dot">
              <Icon size={i === 0 ? 14 : 13} />
            </span>
            <div>
              <b>{e.title}</b>
              {e.lines.map((line, j) => (
                <p key={j}>{line}</p>
              ))}
            </div>
          </div>
        );
      })}
      {ordered.length > 4 && (
        <button
          type="button"
          className="text-button history-expand"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Thu gọn" : "Xem thêm"}
        </button>
      )}
    </div>
  );
}

function formatPickupTime(value: unknown) {
  if (!value) return "";
  return formatApiDateTime(value, {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour12: false,
  });
}

function PickupTicketBox({
  orderId,
  code,
}: {
  orderId: number;
  code: string;
}) {
  const [copied, setCopied] = useState(false);
  const formatted =
    code.length > 8
      ? code
          .replace(/[^A-Za-z0-9]/g, "")
          .toUpperCase()
          .match(/.{1,4}/g)
          ?.join(" ") ?? code
      : code;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="pickup-ticket-box">
      <div className="pickup-ticket-header">
        <span className="pickup-ticket-badge">Phiếu nhận hàng tại quầy</span>
        <p className="pickup-ticket-instruction">
          Đưa mã này hoặc quét mã QR cho nhân viên khi đến nhận:
        </p>
      </div>
      <div className="pickup-ticket-code-row">
        <div className="pickup-code-badge" title="Mã nhận hàng">
          {formatted}
        </div>
        <button
          type="button"
          className={`pickup-copy-btn ${copied ? "copied" : ""}`}
          onClick={handleCopy}
          aria-label="Sao chép mã nhận hàng"
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
          <span>{copied ? "Đã chép" : "Sao chép"}</span>
        </button>
      </div>
      <div className="pickup-qr-frame">
        <PickupQr value={`stillgood:pickup:${orderId}:${code}`} />
      </div>
    </div>
  );
}

function PickupConfirmForm({ orderId }: { orderId: number }) {
  const { busy, confirmPickup } = useMarketplace();
  const [code, setCode] = useState("");
  return (
    <form
      className="pickup-confirm-form"
      onSubmit={(e) => {
        e.preventDefault();
        confirmPickup(orderId, code.trim());
      }}
    >
      <label className="field">
        Đối soát mã Pickup khách đưa
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Nhập mã Pickup"
          required
        />
      </label>
      <button className="primary" disabled={busy || !code.trim()}>
        <Check size={16} /> Xác nhận & hoàn tất
      </button>
    </form>
  );
}

export function OrderDetailPage() {
  const {
    orderDetail: orderDetailBase,
    orderDetailLoading,
    orderDetailError,
    seller,
    busy,
    changeOrder,
    setPendingCancel,
    setChatStoreId,
    retryMomoPayment,
    simulateMockPayment,
    router,
    error,
  } = useMarketplace();
  useLiveTick();
  // The shipment panel can learn that the order moved on (shipper delivered, shop confirmed a return): re-read it.
  const [fresh, setFresh] = useState<Raw | null>(null);
  const syncOrderId = num(raw(orderDetailBase?.order).maDonHang);
  useVisibleRefresh(!busy && syncOrderId ? String(syncOrderId) : "", async (signal) => {
    const data = await request(`/api/orders/${syncOrderId}`, { signal });
    if (!signal.aborted) setFresh(raw(data));
  });
  useEffect(() => setFresh(null), [orderDetailBase]);
  const orderDetail =
    fresh &&
    orderDetailBase &&
    num(raw(fresh.order).maDonHang) ===
      num(raw(orderDetailBase.order).maDonHang)
      ? fresh
      : orderDetailBase;
  const refreshOrder = () => {
    const id = num(raw(orderDetailBase?.order).maDonHang);
    if (id)
      request(`/api/orders/${id}`)
        .then((v) => setFresh(raw(v)))
        .catch(() => {});
  };
  // Deadlines for filing a request are worked out from the server's time that came with the order, not the device clock.
  const serverNow = useServerClock(orderDetail?.serverNow);
  const [claimFor, setClaimFor] = useState<{
    id: number;
    mode: "request" | "exception";
  } | null>(null);
  const {
    loadingOrderId,
    preview,
    dialogOpen,
    executing,
    startReorder,
    confirmReorder,
    closeDialog,
  } = useReorder();

  if (orderDetailLoading) return <OrderDetailSkeleton />;
  if (orderDetailError)
    return <Empty title="Không tải được đơn hàng" detail={orderDetailError} />;
  if (!orderDetail)
    return (
      <Empty
        title="Không tìm thấy đơn hàng"
        detail="Đơn hàng không tồn tại hoặc bạn không có quyền xem."
      >
        <Link href="/don-hang" className="primary">
          Về danh sách đơn hàng
        </Link>
      </Empty>
    );

  const order = raw(orderDetail.order);
  const items = list(orderDetail.items ?? orderDetail.details);
  const pickup = order.loaiNhanHang === "STORE_PICKUP";
  const pickupInfo = raw(orderDetail.pickup);
  const delivery = raw(orderDetail.delivery);
  const status = str(order.trangThaiDonHang);
  const isMomo = list(orderDetail.history).some(
    (h) => ["MOMO checkout", "PAYOS checkout"].includes(str(h.ghiChu)),
  );
  const isPayos = list(orderDetail.history).some((h) => str(h.ghiChu) === "PAYOS checkout");
  const isWallet = list(orderDetail.history).some(
    (h) => str(h.ghiChu) === "WALLET checkout",
  );
  const countdown = pickup
    ? pickupCountdown(
        str(pickupInfo.thoiGianNhanDuKien),
        str(pickupInfo.hanNhan),
        status,
      )
    : null;
  const receiverInfo = (
    <div className="order-receiver-info">
      <div className="form-grid">
        <p className="pickup-line">
          <User size={15} /> {str(order.tenNguoiNhan)}
        </p>
        <p className="pickup-line">
          <Phone size={15} /> {str(order.sdtNguoiNhan)}
        </p>
        {!pickup && str(order.diaChiNhan) && (
          <p className="pickup-line">
            <MapPin size={15} /> {str(order.diaChiNhan)}
          </p>
        )}
        {str(order.ghiChu) && (
          <p className="pickup-line">Ghi chú: {str(order.ghiChu)}</p>
        )}
        <span className="order-type-pill">
          {pickup ? <StoreIcon size={15} /> : <Truck size={15} />}
          {pickup ? "Nhận tại cửa hàng" : "Giao tận nơi"}
        </span>
      </div>
    </div>
  );
  const subtotal = items.reduce(
    (sum, x) => sum + num(x.donGia) * num(x.soLuong),
    0,
  );
  const shippingFee = num(order.phiVanChuyen);
  const discount = num(order.giamGia);
  const sellerNextAction = (() => {
    if (!seller || (pickup && status === "READY_FOR_PICKUP")) return null;
    const next: Record<string, string> = {
      PENDING_CONFIRMATION: "CONFIRMED",
      CONFIRMED: "PREPARING",
      PREPARING:
        order.loaiNhanHang === "DELIVERY"
          ? "READY_FOR_DELIVERY"
          : "READY_FOR_PICKUP",
      READY_FOR_DELIVERY: "SHIPPING",
    };
    // No seller action from here: a DELIVERY order only reaches COMPLETED through
    // the carrier's own delivery confirmation (webhook), never a seller self-report.
    if (
      order.loaiNhanHang === "DELIVERY" &&
      num(delivery.phienBanQuyTrinh) === 2
    ) {
      if (status === "READY_FOR_DELIVERY")
        return (
          <p className="small">
            Đang chờ shipper đến lấy hàng. Bạn không cần bàn giao thủ công.
          </p>
        );
      if (status === "SHIPPING")
        return (
          <p className="small">
            Shipper đang giao hàng. Đơn tự hoàn tất khi giao thành công kèm ảnh
            bằng chứng.
          </p>
        );
      if (status === "RETURN_PENDING") return null;
    }
    if (status === "SHIPPING" && order.loaiNhanHang === "DELIVERY")
      return (
        <p className="small">
          Đơn sẽ tự động hoàn tất khi đơn vị vận chuyển xác nhận đã giao hàng.
        </p>
      );
    return next[status] ? (
      <button
        className="primary cart-checkout-btn"
        disabled={busy}
        onClick={() => changeOrder(num(order.maDonHang), next[status])}
      >
        {actionLabels[next[status]]}
      </button>
    ) : null;
  })();
  const canCancel = seller
    ? [
        "PENDING_PAYMENT",
        "PENDING_CONFIRMATION",
        "CONFIRMED",
        "PREPARING",
      ].includes(status) && order.trangThaiThanhToan === "UNPAID"
    : buyerMayAskToCancel(status, str(order.trangThaiThanhToan));
  return (
    <div className="order-detail-page">
      <Link href="/don-hang" className="text-button order-detail-back">
        <ArrowLeft size={16} /> Quay lại danh sách đơn hàng
      </Link>
      <div className="order-page-header">
        <div>
          <div className="order-page-title">
            <h1>Đơn hàng #{str(order.maDonHang)}</h1>
            <Status value={status} />
          </div>
          <p className="order-page-subtitle">
            Đặt lúc{" "}
            {formatApiDateTime(order.ngayDatHang, {
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            · {formatApiDate(order.ngayDatHang)}
          </p>
        </div>
        <div className="order-page-actions">
          <Link
            href={`/cua-hang/${num(order.maCuaHang)}`}
            className="secondary order-store-link"
          >
            <StoreIcon size={16} />
            {str(orderDetail.storeName) || "Cửa hàng"}
          </Link>
          {canCancel && (
            <button
              type="button"
              className="secondary danger"
              onClick={() => setPendingCancel(num(order.maDonHang))}
            >
              Hủy đơn hàng
            </button>
          )}
          {!seller && (
            <button
              type="button"
              className="secondary order-contact-store"
              onClick={() => setChatStoreId(num(order.maCuaHang))}
            >
              <MessageCircle size={16} /> Liên hệ cửa hàng
            </button>
          )}
          {!seller && (status === "COMPLETED" || status === "CANCELLED") && (
            <button
              type="button"
              className="secondary"
              disabled={loadingOrderId === num(order.maDonHang) || executing}
              onClick={() => startReorder(num(order.maDonHang))}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <RotateCcw size={16} />
              {loadingOrderId === num(order.maDonHang) ? "Đang xử lý…" : "Mua lại"}
            </button>
          )}
        </div>
      </div>
      <OrderTimeline
        status={status}
        pickup={pickup}
        placedAt={str(order.ngayDatHang)}
        history={list(orderDetail.history)}
      />
      <div className="order-layout">
        <div className="order-main">
          {pickup && (
            <div className="panel pickup-panel">
              <h3 className="order-section-title">
                <StoreIcon size={16} /> Thông tin nhận hàng
              </h3>
              <dl className="pickup-receipt-details">
                <div className="pickup-receipt-row">
                  <dt>Người nhận</dt>
                  <dd><strong>{str(order.tenNguoiNhan) || "Khách hàng"}</strong></dd>
                </div>
                {str(order.sdtNguoiNhan) && (
                  <div className="pickup-receipt-row">
                    <dt>Số điện thoại</dt>
                    <dd>{str(order.sdtNguoiNhan)}</dd>
                  </div>
                )}
                <div className="pickup-receipt-row">
                  <dt>Hình thức nhận</dt>
                  <dd>Nhận tại cửa hàng</dd>
                </div>
                {str(orderDetail.storeAddress) && (
                  <div className="pickup-receipt-row">
                    <dt>Địa điểm</dt>
                    <dd>{str(orderDetail.storeAddress)}</dd>
                  </div>
                )}
                {str(orderDetail.storeHotline) && (
                  <div className="pickup-receipt-row">
                    <dt>Hotline cửa hàng</dt>
                    <dd>{str(orderDetail.storeHotline)}</dd>
                  </div>
                )}
                {str(orderDetail.storeGioLamViec) && (
                  <div className="pickup-receipt-row">
                    <dt>Giờ mở cửa</dt>
                    <dd>{str(orderDetail.storeGioLamViec)}</dd>
                  </div>
                )}
                {!!pickupInfo.thoiGianNhanDuKien && (
                  <div className="pickup-receipt-row pickup-receipt-appointment">
                    <dt>Giờ hẹn lấy</dt>
                    <dd>
                      <strong>{formatPickupTime(pickupInfo.thoiGianNhanDuKien)}</strong>
                      {countdown && (
                        <span className={`pickup-countdown-badge ${countdown.tone}`}>
                          {countdown.text}
                        </span>
                      )}
                    </dd>
                  </div>
                )}
                {str(order.ghiChu) && (
                  <div className="pickup-receipt-row">
                    <dt>Ghi chú</dt>
                    <dd>{str(order.ghiChu)}</dd>
                  </div>
                )}
              </dl>
              {!seller &&
                status !== "COMPLETED" &&
                status !== "CANCELLED" &&
                !!pickupInfo.maXacNhan && (
                  <PickupTicketBox
                    orderId={num(order.maDonHang)}
                    code={str(pickupInfo.maXacNhan)}
                  />
                )}
              {seller && status === "READY_FOR_PICKUP" && (
                <PickupConfirmForm orderId={num(order.maDonHang)} />
              )}
            </div>
          )}
          {!pickup && (
            <DeliveryTrackingPanel
              orderId={num(order.maDonHang)}
              delivery={delivery}
              seller={seller}
              onChanged={refreshOrder}
            >
              <h3 className="order-section-title">
                <Truck size={16} /> Thông tin nhận hàng
              </h3>
              {receiverInfo}
            </DeliveryTrackingPanel>
          )}
          <div className="panel order-payment-panel">
            <h3 className="order-section-title">
              <CreditCard size={16} /> Thanh toán
            </h3>
            <p className="pickup-line">
              Phương thức:{" "}
              <b>
                {isMomo
                  ? isPayos ? "Chuyển khoản payOS" : "Ví MoMo"
                  : isWallet
                    ? "Ví StillGood"
                    : "Tiền mặt khi nhận hàng"}
              </b>
            </p>
            <p className="pickup-line">
              Trạng thái: <Status value={str(order.trangThaiThanhToan)} />
            </p>
          </div>
          {!seller && (
            <OrderComplaints
              orderId={num(order.maDonHang)}
              items={items}
              role="Buyer"
              onOpen={(id) => {
                focusComplaint(id);
                router.push("/ho-tro");
              }}
            />
          )}
          <div className="panel order-items-panel">
            <h3 className="order-section-title">
              <Package size={16} /> Sản phẩm trong đơn
            </h3>
            <div className="order-items">
              {items.map((x) => (
                <div className="order-item" key={num(x.maChiTietDonHang)}>
                  {num(x.maSanPham) > 0 ? (
                    <Link className="order-product-photo" href={`/san-pham/${num(x.maSanPham)}`} aria-label={`Xem ${str(x.tenSanPhamSnapshot)}`}>
                      <Photo src={str(x.hinhAnhSnapshot)} alt={str(x.tenSanPhamSnapshot)} />
                    </Link>
                  ) : <Photo src={str(x.hinhAnhSnapshot)} alt={str(x.tenSanPhamSnapshot)} />}
                  <div className="order-item-info">
                    <b>{num(x.maSanPham) > 0 ? <Link className="order-product-name" href={`/san-pham/${num(x.maSanPham)}`}>{str(x.tenSanPhamSnapshot)}</Link> : str(x.tenSanPhamSnapshot)}</b>
                    <span>x{str(x.soLuong)}</span>
                    {seller && str(x.maLoCuaNguoiBan) && (
                      <span className="small order-item-batch">
                        Lô #{str(x.maLoCuaNguoiBan)} · HSD:{" "}
                        {formatApiDateTime(x.hanSuDung)}
                      </span>
                    )}
                    {!seller &&
                      status === "COMPLETED" &&
                      (() => {
                        const claim = raw(
                          raw(orderDetail.claims)[
                            String(num(x.maChiTietDonHang))
                          ],
                        );
                        if (!str(claim.band) && !str(claim.reason)) return null;
                        const tag = claimTag(claim, serverNow);
                        const reason = str(claim.reason);
                        const message = reason.startsWith("Sản phẩm này đã có yêu cầu")
                          ? "Đã có yêu cầu hỗ trợ cho sản phẩm này. Xem tiến trình tại mục Hỗ trợ."
                          : reason.startsWith("Đã hết thời hạn gửi yêu cầu thông thường")
                            ? "Đã hết hạn đổi trả/hoàn tiền. Bạn vẫn có thể báo cáo vấn đề đặc biệt."
                            : reason;
                        return (
                          <span className="order-item-claim">
                            {tag ? (
                              <span className="claim-tag">{tag}</span>
                            ) : (
                              <span className="claim-message">{message}</span>
                            )}
                            {claim.canFile === true && str(claim.band) && (
                              <span className="claim-band">
                                Hạn sử dụng khi nhận: {bandLabels[str(claim.band)]}
                              </span>
                            )}
                            {claim.canFile === true && (
                              <button
                                type="button"
                                className="secondary"
                                onClick={() =>
                                  setClaimFor({
                                    id: num(x.maChiTietDonHang),
                                    mode: "request",
                                  })
                                }
                              >
                                {claimButtonLabel(claim)}
                              </button>
                            )}
                            {claim.canFile !== true &&
                              claim.exceptionAllowed === true && (
                                <button
                                  type="button"
                                  className="secondary"
                                  onClick={() =>
                                    setClaimFor({
                                      id: num(x.maChiTietDonHang),
                                      mode: "exception",
                                    })
                                  }
                                >
                                  Báo cáo vấn đề đặc biệt
                                </button>
                              )}
                          </span>
                        );
                      })()}
                  </div>
                  <strong>{money(num(x.donGia) * num(x.soLuong))}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="panel order-history-panel">
            <h3 className="order-section-title">Lịch sử đơn hàng</h3>
            <HistoryTimeline
              entries={list(orderDetail.history).map((h) => ({
                key: num(h.maLichSuDonHang),
                status: str(h.trangThaiMoi),
                title: label[str(h.trangThaiMoi)] || str(h.trangThaiMoi),
                lines: str(h.ghiChu)
                  ? [historyNote(str(h.ghiChu), str(h.trangThaiMoi))]
                  : [],
                time: formatApiDateTime(h.thoiGian),
              }))}
            />
          </div>
        </div>
        <aside className="order-aside">
          {error && (
            <p className="warning" role="alert">
              {error}
            </p>
          )}
          {claimFor && (
            <ComplaintForm
              orderId={num(order.maDonHang)}
              defaultItemId={claimFor.id}
              initialMode={claimFor.mode}
              onClose={() => setClaimFor(null)}
              onSent={() => {
                setClaimFor(null);
                router.push("/ho-tro");
              }}
            />
          )}
          <section
            className="order-summary-card"
            aria-label="Tóm tắt thanh toán"
          >
            <h3 className="order-summary-title">Tóm tắt thanh toán</h3>
            <dl className="order-summary-lines">
              <div className="order-summary-line">
                <dt>Tạm tính ({items.length} sản phẩm)</dt>
                <dd>{money(subtotal)}</dd>
              </div>
              {discount > 0 && (
                <div className="order-summary-line is-discount">
                  <dt>Giảm giá</dt>
                  <dd>−{money(discount)}</dd>
                </div>
              )}
              <div className="order-summary-line">
                <dt>Phí vận chuyển</dt>
                <dd>{shippingFee > 0 ? money(shippingFee) : "Miễn phí"}</dd>
              </div>
              <div className="order-summary-line total">
                <dt>Tổng thanh toán</dt>
                <dd>{money(num(order.tongTien))}</dd>
              </div>
            </dl>
            <div className="order-summary-actions">
              {!seller && isMomo && status === "PENDING_PAYMENT" && (
                <>
                  <button
                    className="primary cart-checkout-btn"
                    disabled={busy}
                    onClick={() => retryMomoPayment(num(order.maDonHang))}
                  >
                    {busy ? "Đang chuyển…" : isPayos ? "Thanh toán qua payOS" : "Thanh toán qua MoMo"}
                  </button>
                  {!isPayos && <button
                    className="secondary cart-checkout-btn"
                    style={{
                      backgroundColor: "#0284c7",
                      color: "#fff",
                      borderColor: "#0284c7",
                    }}
                    disabled={busy}
                    onClick={() =>
                      simulateMockPayment(num(order.maDonHang), "DEMO_SUCCESS")
                    }
                    title="Mô phỏng thanh toán trực tiếp cho buổi bảo vệ đồ án"
                  >
                    {busy ? "Đang xử lý…" : "⚡ Mô phỏng thanh toán (DEMO)"}
                  </button>}
                </>
              )}
              {sellerNextAction}
            </div>
          </section>
        </aside>
      </div>
      {dialogOpen && preview && (
        <ReorderModal
          preview={preview}
          onClose={closeDialog}
          onConfirm={confirmReorder}
          executing={executing}
        />
      )}
    </div>
  );
}
