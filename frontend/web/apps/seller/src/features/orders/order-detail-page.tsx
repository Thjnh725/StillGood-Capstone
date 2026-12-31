"use client";
import { useVisibleRefresh } from "../../../../../packages/shared/use-visible-refresh";
import {
  Check,
  Clock,
  MapPin,
  Phone,
  Store as StoreIcon,
  Truck,
  User,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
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
  send,
  str,
  formatApiDateTime,
} from "../../lib/api";
import { focusComplaint } from "../feedback/complaint-focus";
import { OrderComplaints } from "../feedback/order-complaints";
import { useMarketplace } from "../shared/marketplace-provider";
import { pickupCountdown, useLiveTick } from "./pickup-countdown";
import { PickupQr } from "./pickup-qr";
import { ShipmentPanel } from "./shipment-panel";
import { PickupScanner } from "./pickup-scanner";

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
    if (note === "MOMO checkout") return "Đặt hàng · Thanh toán qua MoMo";
    if (note === "WALLET checkout") return "Đặt hàng · Thanh toán bằng Ví StillGood";
  }
  return note;
}

function timelineStages(pickup: boolean) {
  return [
    {
      id: "confirm",
      text: "Chờ xác nhận",
      statuses: ["PENDING_PAYMENT", "PENDING_CONFIRMATION"],
    },
    {
      id: "pack",
      text: "Đang đóng gói",
      statuses: ["CONFIRMED", "PREPARING"],
    },
    {
      id: "handoff",
      text: pickup ? "Chờ khách lấy" : "Đang giao hàng",
      statuses: ["READY_FOR_DELIVERY", "SHIPPING", "READY_FOR_PICKUP"],
    },
    { id: "done", text: "Hoàn thành", statuses: ["COMPLETED"] },
  ] as const;
}

function OrderTimeline({
  status,
  pickup,
}: {
  status: string;
  pickup: boolean;
}) {
  if (status === "CANCELLED" || status === "RETURN_PENDING" || status === "RETURNED") return null;
  const stages = timelineStages(pickup);
  const activeIndex = stages.findIndex((s) =>
    (s.statuses as readonly string[]).includes(status),
  );
  return (
    <div className="order-timeline">
      {stages.map((stage, i) => (
        <div
          key={stage.id}
          className={
            i < activeIndex
              ? "timeline-step done"
              : i === activeIndex
                ? "timeline-step active"
                : "timeline-step"
          }
        >
          <span className="timeline-dot" />
          <span className="timeline-text">{stage.text}</span>
        </div>
      ))}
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
        createShipment(orderId, { maDVVC: Number(carrierId), trongLuongGram: weightGram });
      }}
    >
      <p className="small" role="status">
        Hệ thống chưa tìm được đơn vị vận chuyển phù hợp. Vui lòng chọn đơn vị vận chuyển để tiếp tục.
      </p>
      <label className="field">
        Đơn vị vận chuyển
        <select value={carrierId} onChange={(e) => setCarrierId(e.target.value)} required>
          <option value="">Chọn đơn vị</option>
          {carriers.map((c) => (
            <option key={num(c.maDVVC)} value={num(c.maDVVC)}>
              {str(c.tenDVVC)}
            </option>
          ))}
        </select>
      </label>
      <button className="primary" disabled={busy || !carrierId || weightGram < 1}>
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
        {seller && trangThaiVanChuyen === "WAITING_ASSIGNMENT" && !num(delivery.maDVVC) && (
          <CarrierFallbackForm orderId={orderId} carriers={carriers} weightGram={num(delivery.trongLuongGram)} />
        )}
        <ShipmentPanel
          orderId={orderId}
          role={seller ? "seller" : "buyer"}
          onChanged={onChanged}
          carrierName={str(carriers.find((c) => num(c.maDVVC) === num(delivery.maDVVC))?.tenDVVC)}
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
      <h3 className="order-section-title">Thông tin vận chuyển</h3>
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
        <div className="order-shipping-history">
          {history.map((h) => (
            <div className="history-row" key={num(h.maLichSuVanChuyen)}>
              <span className="history-dot" />
              <div>
                <b>{label[str(h.trangThai)] || str(h.trangThai)}</b>
                {str(h.viTri) && <p>{str(h.viTri)}</p>}
                {str(h.ghiChu) && <p>{str(h.ghiChu)}</p>}
                {!!h.thoiGian && (
                  <small className="small">
                    {formatApiDateTime(h.thoiGian)}
                  </small>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

function PickupConfirmForm({ orderId }: { orderId: number }) {
  const { busy, confirmPickup } = useMarketplace();
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [checking, setChecking] = useState(false);
  const [verified, setVerified] = useState<Raw | null>(null);
  const [scanError, setScanError] = useState("");

  async function verify(body: Record<string, unknown>, fallbackCode: string) {
    setChecking(true);
    setScanError("");
    try {
      const result = raw(await send("/api/orders/pickup/verify", "POST", body));
      if (num(result.maDonHang) !== orderId) {
        setVerified(null);
        setScanError(`Mã này thuộc đơn #${num(result.maDonHang)}, không phải đơn đang mở.`);
        return;
      }
      setCode(fallbackCode);
      setVerified(result);
    } catch (e) {
      setVerified(null);
      setScanError(e instanceof Error ? e.message : "Không xác minh được mã.");
    } finally {
      setChecking(false);
    }
  }

  function onScanned(text: string) {
    setScanning(false);
    const parts = text.trim().split(":");
    verify({ qrPayload: text }, parts[3] ?? "");
  }

  return (
    <form
      className="pickup-confirm-form"
      onSubmit={(e) => {
        e.preventDefault();
        confirmPickup(orderId, code.trim());
      }}
    >
      <div className="pickup-confirm-heading">
        <h3>Xác nhận khách nhận hàng</h3>
        <p>Quét mã QR khách cung cấp hoặc nhập mã nhận hàng để kiểm tra đơn trước khi hoàn tất.</p>
      </div>
      {scanning ? (
        <>
          <PickupScanner
            onResult={onScanned}
            onError={(message) => {
              setScanning(false);
              setScanError(message);
            }}
          />
          <button type="button" className="secondary" onClick={() => setScanning(false)}>
            Hủy quét
          </button>
        </>
      ) : (
        <button
          type="button"
          className="secondary"
          disabled={busy || checking}
          onClick={() => {
            setVerified(null);
            setScanError("");
            setScanning(true);
          }}
        >
          Quét QR khách đưa
        </button>
      )}
      <label className="field">
        Mã nhận hàng
        <input
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setVerified(null);
          }}
          placeholder="Nhập mã nhận hàng"
        />
      </label>
      {!verified && code.trim() && (
        <button
          type="button"
          className="secondary"
          disabled={checking}
          onClick={() => verify({ maDonHang: orderId, maXacNhan: code.trim() }, code.trim())}
        >
          {checking ? "Đang kiểm tra…" : "Kiểm tra mã"}
        </button>
      )}
      {verified && (
        <p className="small">
          Đã khớp: {num(verified.soMatHang)} sản phẩm · {money(num(verified.tongTien))} ·{" "}
          {str(verified.trangThaiThanhToan) === "PAID" ? "Đã thanh toán" : "Thu tiền khi nhận"}
          {verified.quaHan ? " · Đã quá hạn nhận" : ""}
        </p>
      )}
      {scanError && (
        <p className="warning" role="alert">
          {scanError}
        </p>
      )}
      <button className="primary" disabled={busy || !code.trim() || !verified}>
        <Check size={16} /> Xác nhận & hoàn tất
      </button>
    </form>
  );
}

export function OrderDetailPage() {
  const {
    orderDetail: orderDetailBase,
    seller,
    busy,
    changeOrder,
    setPendingCancel,
    retryMomoPayment,
    setSellerTab,
    setOrderDetail,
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
    fresh && orderDetailBase && num(raw(fresh.order).maDonHang) === num(raw(orderDetailBase.order).maDonHang)
      ? fresh
      : orderDetailBase;
  const refreshOrder = () => {
    const id = num(raw(orderDetailBase?.order).maDonHang);
    if (id) request(`/api/orders/${id}`).then((v) => setFresh(raw(v))).catch(() => {});
  };
  if (!orderDetail) return null;
  const order = raw(orderDetail.order);
  const items = list(orderDetail.items ?? orderDetail.details);
  const pickup = order.loaiNhanHang === "STORE_PICKUP";
  const pickupInfo = raw(orderDetail.pickup);
  const delivery = raw(orderDetail.delivery);
  const status = str(order.trangThaiDonHang);
  const isMomo = list(orderDetail.history).some(
    (h) => str(h.ghiChu) === "MOMO checkout",
  );
  const countdown = pickup
    ? pickupCountdown(str(pickupInfo.thoiGianNhanDuKien), str(pickupInfo.hanNhan), status)
    : null;
  const receiverInfo = (
    <div className="order-receiver-info">
      <div className="form-grid">
        <p className="pickup-line">
          <User size={15} /> Người nhận: {str(order.tenNguoiNhan)} ·{" "}
          {str(order.sdtNguoiNhan)}
        </p>
        {!pickup && str(order.diaChiNhan) && (
          <p className="pickup-line">
            <MapPin size={15} /> Địa chỉ: {str(order.diaChiNhan)}
          </p>
        )}
        <p className="pickup-line">
          {pickup ? <StoreIcon size={15} /> : <Truck size={15} />} Hình thức:{" "}
          {pickup ? "Nhận tại cửa hàng" : "Giao tận nơi"}
        </p>
        <p className="pickup-line">
          Thanh toán: <Status value={str(order.trangThaiThanhToan)} />
        </p>
      </div>
    </div>
  );
  return (
    <div className="order-detail-page">
      <div className="order-store-bar">
        <Link
          href={`/cua-hang/${num(order.maCuaHang)}`}
          className="order-store-link"
        >
          <StoreIcon size={16} />
          {str(orderDetail.storeName) || "Cửa hàng"}
        </Link>
        <Status value={status} />
      </div>
      <OrderTimeline status={status} pickup={pickup} />
      {pickup && (
        <div className="panel pickup-panel">
          <h3 className="order-section-title">Thông tin nhận hàng</h3>
          {str(orderDetail.storeAddress) && (
            <p className="pickup-line">
              <MapPin size={15} /> {str(orderDetail.storeAddress)}
            </p>
          )}
          <div className="form-grid">
            {str(orderDetail.storeHotline) && (
              <p className="pickup-line">
                <Phone size={15} /> {str(orderDetail.storeHotline)}
              </p>
            )}
            {str(orderDetail.storeGioLamViec) && (
              <p className="pickup-line">
                <Clock size={15} /> {str(orderDetail.storeGioLamViec)}
              </p>
            )}
            {!!pickupInfo.thoiGianNhanDuKien && (
              <p className="pickup-line">
                <b>Giờ hẹn lấy:</b>{" "}
                {formatPickupTime(pickupInfo.thoiGianNhanDuKien)}
                {countdown && (
                  <span className={`pickup-countdown-badge ${countdown.tone}`}>
                    {countdown.text}
                  </span>
                )}
              </p>
            )}
          </div>
          {!seller &&
            status !== "COMPLETED" &&
            status !== "CANCELLED" &&
            !!pickupInfo.maXacNhan && (
              <div className="pickup-code-box">
                <span className="small">
                  Đưa mã này cho cửa hàng khi đến nhận:
                </span>
                <strong className="pickup-code">
                  {str(pickupInfo.maXacNhan)}
                </strong>
                <PickupQr value={`stillgood:pickup:${num(order.maDonHang)}:${str(pickupInfo.maXacNhan)}`} />
              </div>
            )}
          {receiverInfo}
        </div>
      )}
      {!pickup && (
        <DeliveryTrackingPanel
          orderId={num(order.maDonHang)}
          delivery={delivery}
          seller={seller}
          onChanged={refreshOrder}
        >
          {receiverInfo}
        </DeliveryTrackingPanel>
      )}
      {seller && (
        <OrderComplaints
          orderId={num(order.maDonHang)}
          items={items}
          role="Seller"
          onOpen={(id) => {
            setOrderDetail(null);
            setSellerTab("complaints");
            focusComplaint(id);
          }}
        />
      )}
      <section className="panel seller-order-products">
      <h3 className="order-section-title">Sản phẩm trong đơn</h3>
      <div className="order-items">
        {items.map((x) => (
          <div className="order-item" key={num(x.maChiTietDonHang)}>
            {num(x.maSanPham) > 0 ? <a
              className="order-product-photo"
              href={`${window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" ? "http://127.0.0.1:3000" : "http://localhost:3000"}/san-pham/${num(x.maSanPham)}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Xem sản phẩm ${str(x.tenSanPhamSnapshot)} (mở tab mới)`}
            ><Photo src={str(x.hinhAnhSnapshot)} alt={str(x.tenSanPhamSnapshot)} /></a> : <Photo
              src={str(x.hinhAnhSnapshot)}
              alt={str(x.tenSanPhamSnapshot)}
            />}
            <div className="order-item-info">
              <b>{num(x.maSanPham) > 0 ? <a
                className="order-product-link"
                href={`${window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" ? "http://127.0.0.1:3000" : "http://localhost:3000"}/san-pham/${num(x.maSanPham)}`}
                target="_blank"
                rel="noopener noreferrer"
              >{str(x.tenSanPhamSnapshot)}</a> : str(x.tenSanPhamSnapshot)}</b>
              <span>
                x{str(x.soLuong)} · {money(num(x.donGia))}
              </span>
              {seller && str(x.maLoCuaNguoiBan) && (
                <span className="small order-item-batch">
                  Lô #{str(x.maLoCuaNguoiBan)} · HSD:{" "}
                  {formatApiDateTime(x.hanSuDung)}
                </span>
              )}
            </div>
            <strong>{money(num(x.donGia) * num(x.soLuong))}</strong>
          </div>
        ))}
      </div>
      <div className="order-total-row">
        <span>Thành tiền</span>
        <strong>{money(num(order.tongTien))}</strong>
      </div>
      </section>
      <section className="panel seller-order-history">
      <h3 className="order-section-title">Lịch sử đơn hàng</h3>
      {list(orderDetail.history).map((h) => (
        <div className="history-row" key={num(h.maLichSuDonHang)}>
          <span className="history-dot" />
          <div className="seller-history-content">
            <div className="seller-history-heading">
              <b>{label[str(h.trangThaiMoi)] || str(h.trangThaiMoi)}</b>
              <span className="seller-history-time">{formatApiDateTime(h.thoiGian, { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }, "Chưa có thời gian")}</span>
            </div>
            {str(h.ghiChu) && (
              <p>{historyNote(str(h.ghiChu), str(h.trangThaiMoi))}</p>
            )}
          </div>
        </div>
      ))}
      </section>
      <div className="toolbar">
        {seller && pickup && status === "READY_FOR_PICKUP" ? (
          <PickupConfirmForm orderId={num(order.maDonHang)} />
        ) : (
          seller &&
          (() => {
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
            if (order.loaiNhanHang === "DELIVERY" && num(delivery.phienBanQuyTrinh) === 2) {
              if (status === "READY_FOR_DELIVERY")
                return <p className="small">Đang chờ shipper đến lấy hàng. Bạn không cần bàn giao thủ công.</p>;
              if (status === "SHIPPING")
                return <p className="small">Shipper đang giao hàng. Đơn tự hoàn tất khi giao thành công kèm ảnh bằng chứng.</p>;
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
                className="primary"
                disabled={busy}
                onClick={() => changeOrder(num(order.maDonHang), next[status])}
              >
                {actionLabels[next[status]]}
              </button>
            ) : null;
          })()
        )}
        {!seller && isMomo && status === "PENDING_PAYMENT" && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => retryMomoPayment(num(order.maDonHang))}
          >
            {busy ? "Đang chuyển…" : "Thanh toán lại qua MoMo"}
          </button>
        )}
        {[
          "PENDING_PAYMENT",
          "PENDING_CONFIRMATION",
          ...(seller ? ["CONFIRMED", "PREPARING"] : []),
        ].includes(status) &&
          order.trangThaiThanhToan === "UNPAID" && (
            <button
              className="secondary danger"
              onClick={() => setPendingCancel(num(order.maDonHang))}
            >
              Hủy đơn hàng
            </button>
          )}
      </div>
      {error && <p className="warning">{error}</p>}
    </div>
  );
}
