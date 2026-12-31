"use client";
import { PaginatedList } from "../../packages/shared/paginated-list";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Ban,
  CircleCheck,
  Clock,
  CreditCard,
  MapPin,
  MessageCircle,
  PackageSearch,
  RefreshCw,
  Search,
  Store as StoreIcon,
  Truck,
  X,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { Modal } from "../../components/ui/modal";
import { Photo } from "../../components/ui/photo";
import { label, list, money, num, request, send, str, type Raw, formatApiDate } from "../../lib/api";
import { complaintHint, kindLabel } from "../feedback/feedback-api";
import { focusComplaint } from "../feedback/complaint-focus";
import { OrderFeedback } from "../feedback/order-feedback";
import { useMarketplace } from "../shared/marketplace-provider";
import { buyerMayAskToCancel } from "./cancel-rules";
import { pickupCountdownFrom, useLiveTick } from "./pickup-countdown";
import { useReorder } from "./use-reorder";
import { ReorderModal } from "./reorder-dialog";

const shippingStatuses = [
  "CONFIRMED",
  "PREPARING",
  "READY_FOR_DELIVERY",
  "READY_FOR_PICKUP",
  "SHIPPING",
  "RETURN_PENDING",
];

type TabId =
  | "all"
  | "pending_payment"
  | "pending_confirmation"
  | "shipping"
  | "completed"
  | "cancelled"
  | "return_refund"
  | "pickup"
  | "delivery";

const tabs: { id: TabId; text: string }[] = [
  { id: "all", text: "Tất cả" },
  { id: "pending_payment", text: "Chờ thanh toán" },
  { id: "pending_confirmation", text: "Chờ xác nhận" },
  { id: "shipping", text: "Vận chuyển" },
  { id: "completed", text: "Hoàn thành" },
  { id: "cancelled", text: "Đã hủy" },
  { id: "return_refund", text: "Trả hàng/Hoàn tiền" },
  { id: "pickup", text: "Nhận tại cửa hàng" },
  { id: "delivery", text: "Giao tận nơi" },
];

function matchesTab(o: Record<string, unknown>, tab: TabId): boolean {
  const status = str(o.trangThaiDonHang);
  if (tab === "all") return true;
  if (tab === "return_refund") return o.previewCoKhieuNaiDangXuLy === true || status === "RETURN_PENDING" || status === "RETURNED";
  if (tab === "pending_payment") return status === "PENDING_PAYMENT";
  if (tab === "pending_confirmation") return status === "PENDING_CONFIRMATION";
  if (tab === "shipping") return shippingStatuses.includes(status);
  if (tab === "completed") return status === "COMPLETED";
  if (tab === "cancelled") return status === "CANCELLED";
  if (tab === "pickup") return str(o.loaiNhanHang) === "STORE_PICKUP";
  if (tab === "delivery") return str(o.loaiNhanHang) === "DELIVERY";
  return true;
}

type Tone = "warn" | "info" | "ok" | "muted" | "bad";
function statusTone(status: string): { tone: Tone; icon: LucideIcon } {
  if (status === "PENDING_PAYMENT") return { tone: "warn", icon: CreditCard };
  if (status === "PENDING_CONFIRMATION") return { tone: "warn", icon: Clock };
  if (shippingStatuses.includes(status)) return { tone: "info", icon: Truck };
  if (status === "COMPLETED") return { tone: "ok", icon: CircleCheck };
  if (status === "CANCELLED") return { tone: "muted", icon: Ban };
  if (status === "RETURNED") return { tone: "muted", icon: Ban };
  return { tone: "bad", icon: Clock };
}

/** One short, helpful sentence that tells the buyer what happens next. */
function hint(status: string, pickup: boolean, canReview: boolean) {
  if (status === "PENDING_PAYMENT") return "Hoàn tất thanh toán để cửa hàng xác nhận đơn.";
  if (status === "PENDING_CONFIRMATION") return "Cửa hàng đang xác nhận đơn của bạn.";
  if (status === "READY_FOR_PICKUP") return "Đơn đã sẵn sàng — hãy đến cửa hàng nhận hàng.";
  if (status === "SHIPPING") return "Đơn đang trên đường giao đến bạn.";
  if (status === "RETURN_PENDING") return "Giao hàng chưa thành công, hàng đang được hoàn về cửa hàng.";
  if (status === "RETURNED") return "Hàng đã hoàn về cửa hàng. Nếu bạn đã thanh toán trước, yêu cầu hoàn tiền sẽ được xử lý riêng.";
  if (shippingStatuses.includes(status))
    return pickup ? "Cửa hàng đang chuẩn bị đơn." : "Đơn đang được chuẩn bị để giao.";
  if (status === "COMPLETED" && canReview) return "Hãy chia sẻ trải nghiệm để giúp người mua khác.";
  return "";
}

// One line on an order card: how its complaint(s) stand, and whether the buyer has something to do.
function ComplaintChip({ items, onChanged }: { items: Raw[]; onChanged: () => void }) {
  const [withdrawing, setWithdrawing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const open = items.filter(
    (c) => !["RESOLVED", "REJECTED", "CLOSED"].includes(str(c.trangThai)),
  );
  const attention = items.map((c) => complaintHint(c, "Buyer")).find(Boolean);
  const first = items[0];
  const withdrawTarget = items.find((c) => ["SUBMITTED", "AWAITING_SELLER", "IN_REVIEW", "NEEDS_EVIDENCE"].includes(str(c.trangThai)));
  const requestName = kindLabel(first) === "Yêu cầu đổi/hoàn"
    ? "Yêu cầu đổi trả / hoàn tiền"
    : kindLabel(first);
  const text =
    items.length === 1
      ? `${requestName} #${num(first.maKhieuNai)}`
      : `${items.length} yêu cầu hỗ trợ sau mua`;
  const progress = items.length === 1
    ? `Trạng thái: ${label[str(first.trangThai)] || str(first.trangThai)}`
    : `${open.length} yêu cầu đang được xử lý`;
  return (
    <div className="bo-complaint-area">
    <Link
      href="/ho-tro"
      className={"bo-complaint" + (attention ? " attn" : "")}
      onClick={(event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const target = items.length === 1 ? first : open[0] ?? first;
        const id = num(target?.maKhieuNai);
        if (id > 0) focusComplaint(id);
      }}
    >
      <span className="bo-complaint-copy">
        <span className="bo-complaint-title">{text}</span>
        <span className="bo-complaint-progress">{progress}</span>
      </span>
      {attention && <b>{attention}</b>}
      <span className="bo-complaint-go">Theo dõi yêu cầu →</span>
    </Link>
    {withdrawTarget && <button type="button" className="bo-withdraw" onClick={() => { setFailure(""); setWithdrawing(true); }}>Rút yêu cầu / khiếu nại</button>}
    {withdrawing && withdrawTarget && (
      <Modal title={`Rút yêu cầu #${num(withdrawTarget.maKhieuNai)}?`} onClose={() => { if (!saving) setWithdrawing(false); }}>
        <p>Yêu cầu sẽ được đóng. Bạn chỉ được gửi lại một lần cho sản phẩm này nếu vẫn còn thời hạn.</p>
        <form onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          const form = new FormData(event.currentTarget);
          setSaving(true); setFailure("");
          try {
            await send(`/api/complaints/${num(withdrawTarget.maKhieuNai)}/withdraw`, "POST", { lyDo: String(form.get("reason") || "").trim() || null });
            setWithdrawing(false); onChanged();
          } catch (error) { setFailure(error instanceof Error ? error.message : "Không rút được yêu cầu."); }
          finally { setSaving(false); }
        }}>
          <label className="field">Lý do rút yêu cầu<input name="reason" maxLength={500} disabled={saving} /></label>
          {failure && <p className="warning" role="alert">{failure}</p>}
          <div className="toolbar">
            <button type="button" className="secondary" disabled={saving} onClick={() => setWithdrawing(false)}>Giữ yêu cầu</button>
            <button className="primary" disabled={saving}>{saving ? "Đang xử lý…" : "Xác nhận rút"}</button>
          </div>
        </form>
      </Modal>
    )}
    </div>
  );
}

export function BuyerOrdersView() {
  const {
    orders,
    ordersState,
    session,
    seller,
    setPendingCancel,
    setChatStoreId,
    busy,
    perform,
    refreshPrivate,
  } = useMarketplace();
  const [tab, setTab] = useState<TabId>("all");
  const [query, setQuery] = useState("");
  // The buyer's complaints, shown on the order each one belongs to so they are noticed without opening Support.
  const [complaints, setComplaints] = useState<Raw[]>([]);
  const [complaintVersion, setComplaintVersion] = useState(0);
  const isBuyer = session?.role === "Buyer";
  const {
    loadingOrderId,
    preview,
    dialogOpen,
    executing,
    startReorder,
    confirmReorder,
    closeDialog,
  } = useReorder();
  useEffect(() => {
    if (!isBuyer) return;
    let active = true;
    request("/api/complaints")
      .then((result) => {
        if (active) setComplaints(list(result));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isBuyer, complaintVersion]);
  const complaintsByOrder = useMemo(() => {
    const map = new Map<number, Raw[]>();
    for (const c of complaints) {
      const key = num(c.maDonHang);
      map.set(key, [...(map.get(key) ?? []), c]);
    }
    return map;
  }, [complaints]);
  useLiveTick();

  if (session && ["Staff", "Admin"].includes(session.role))
    return (
      <Empty
        title="Quản lý hỗ trợ"
        detail="Vui lòng sử dụng trang Hỗ trợ để xử lý khiếu nại của khách hàng."
      />
    );
  if (ordersState.token !== session?.accessToken || ordersState.loading)
    return (
      <div className="bo" aria-busy="true">
        <div className="bo-skel" role="status" aria-label="Đang tải đơn hàng">
          {[0, 1, 2].map((i) => (
            <div className="bo-skel-card" key={i} aria-hidden="true">
              <span className="bo-skel-line w40" />
              <span className="bo-skel-row">
                <span className="bo-skel-thumb" />
                <span className="bo-skel-col">
                  <span className="bo-skel-line w70" />
                  <span className="bo-skel-line w50" />
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  if (ordersState.error)
    return (
      <Empty title="Không tải được đơn hàng" detail={ordersState.error}>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => perform(refreshPrivate)}
        >
          Thử lại
        </button>
      </Empty>
    );

  const needle = query.trim().toLowerCase();
  const bySearch = (o: Record<string, unknown>) =>
    !needle ||
    str(o.storeName).toLowerCase().includes(needle) ||
    str(o.maDonHang).toLowerCase().includes(needle) ||
    str(o.previewName).toLowerCase().includes(needle);
  // Counts follow the search box, so a tab's number always predicts its list length.
  const searched = orders.filter(bySearch);
  const filtered = searched.filter((o) => matchesTab(o, tab));

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? tabs.length - 1
          : (index + step + tabs.length) % tabs.length;
    setTab(tabs[next].id);
    document.getElementById(`bo-tab-${tabs[next].id}`)?.focus();
  };

  return (
    <div className="bo">

      <div className="bo-tabs" role="tablist" aria-label="Trạng thái đơn hàng">
        {tabs.map((t, i) => {
          const count = searched.filter((o) => matchesTab(o, t.id)).length;
          return (
            <button
              key={t.id}
              id={`bo-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-controls="bo-panel"
              tabIndex={tab === t.id ? 0 : -1}
              className={`bo-tab${tab === t.id ? " active" : ""}`}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => onTabKey(e, i)}
            >
              {t.text}
              {t.id !== "all" && count > 0 && (
                <span className="bo-count">{count}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="bo-tools">
        <label className="bo-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên shop, mã đơn hoặc sản phẩm"
            aria-label="Tìm đơn hàng theo tên shop, mã đơn hoặc sản phẩm"
          />
          {query && (
            <button
              type="button"
              className="bo-clear"
              aria-label="Xóa từ khóa tìm kiếm"
              onClick={() => setQuery("")}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </label>
        <button
          type="button"
          className="bo-refresh"
          disabled={busy}
          aria-label="Làm mới danh sách đơn hàng"
          title="Làm mới"
          onClick={() => perform(refreshPrivate)}
        >
          <RefreshCw
            size={18}
            aria-hidden="true"
            className={busy ? "spin" : undefined}
          />
        </button>
      </div>

      <div id="bo-panel" role="tabpanel" aria-labelledby={`bo-tab-${tab}`}>
        {!orders.length ? (
          <div className="bo-empty">
            <PackageSearch size={44} aria-hidden="true" />
            <h2>Bạn chưa có đơn hàng nào</h2>
            <p>Khám phá thực phẩm còn hạn với giá tốt và đặt đơn đầu tiên.</p>
            <Link className="bo-cta" href="/">
              Khám phá ưu đãi
            </Link>
          </div>
        ) : !filtered.length ? (
          <div className="bo-empty">
            <PackageSearch size={44} aria-hidden="true" />
            <h2>Không có đơn hàng phù hợp</h2>
            <p>
              {needle
                ? "Thử từ khóa khác hoặc xóa bộ lọc tìm kiếm."
                : "Chưa có đơn nào trong mục này."}
            </p>
            {(needle || tab !== "all") && (
              <button
                type="button"
                className="bo-cta secondary-cta"
                onClick={() => {
                  setQuery("");
                  setTab("all");
                }}
              >
                Xem tất cả đơn hàng
              </button>
            )}
          </div>
        ) : (
          <ul className="bo-list">
            {(<PaginatedList items={filtered} list>{(pageItems) => pageItems.map((o) => {
              const status = str(o.trangThaiDonHang);
              const storeId = num(o.maCuaHang);
              const pickup = str(o.loaiNhanHang) === "STORE_PICKUP";
              const canReview =
                !seller && status === "COMPLETED" && num(o.previewItemId) > 0;
              const canCancel =
                !seller &&
                buyerMayAskToCancel(status, str(o.trangThaiThanhToan));
              const canReorder =
                !seller && (status === "COMPLETED" || status === "CANCELLED");
              const { tone, icon: StatusIcon } = statusTone(status);
              const countdown = pickup ? pickupCountdownFrom(o, status) : null;
              const note =
                countdown?.text ?? hint(status, pickup, canReview && o.previewDaDanhGia !== true);
              const more = num(o.itemCount) - 1;
              return (
                <li className="bo-card" key={num(o.maDonHang)}>
                  <div className="bo-card-head">
                    <Link href={`/cua-hang/${storeId}`} className="bo-store">
                      <StoreIcon size={16} aria-hidden="true" />
                      {str(o.storeName) || "Cửa hàng"}
                    </Link>
                    <button
                      type="button"
                      className="bo-chat"
                      aria-label={`Chat với ${str(o.storeName) || "cửa hàng"}`}
                      onClick={() =>
                        setChatStoreId(
                          storeId,
                          `Tôi cần hỗ trợ về đơn #${str(o.maDonHang)} (${str(o.previewName)}).`,
                        )
                      }
                    >
                      <MessageCircle size={16} aria-hidden="true" />
                      <span>Chat</span>
                    </button>
                    <span className="bo-order-meta">
                      #{str(o.maDonHang)} ·{" "}
                      {formatApiDate(o.ngayDatHang)}
                    </span>
                    <span className={`bo-status ${tone}`}>
                      <StatusIcon size={14} aria-hidden="true" />
                      {label[status] || status}
                    </span>
                  </div>

                  <Link
                    href={`/don-hang/${num(o.maDonHang)}`}
                    className="bo-body"
                    aria-label={`Xem chi tiết đơn #${str(o.maDonHang)}`}
                  >
                    <Photo src={str(o.previewImage)} alt="" />
                    <span className="bo-info">
                      <b>{str(o.previewName)}</b>
                      {more > 0 && <small>và {more} sản phẩm khác</small>}
                      <span className="bo-meta">
                        {num(o.previewSoLuong) > 0 && (
                          <span>
                            x{num(o.previewSoLuong)}
                            {str(o.previewDonViTinh) ? ` ${str(o.previewDonViTinh)}` : ""}
                          </span>
                        )}
                        <span className="bo-chip">
                          {pickup ? "Nhận tại cửa hàng" : "Giao tận nơi"}
                        </span>
                        {countdown && (
                          <span className={`bo-pickup-tag ${countdown.tone}`}>
                            {countdown.text}
                          </span>
                        )}
                      </span>
                      {pickup && str(o.storeAddress) && (
                        <span className="bo-address">
                          <MapPin size={13} aria-hidden="true" />
                          {str(o.storeAddress)}
                        </span>
                      )}
                    </span>
                    <span className="bo-total">
                      <small>Thành tiền</small>
                      <strong>{money(num(o.tongTien))}</strong>
                    </span>
                  </Link>

                  <div className="bo-foot">
                    {(complaintsByOrder.get(num(o.maDonHang))?.length ?? 0) > 0 && (
                      <ComplaintChip items={complaintsByOrder.get(num(o.maDonHang)) ?? []} onChanged={() => setComplaintVersion((v) => v + 1)} />
                    )}
                    {note && (complaintsByOrder.get(num(o.maDonHang))?.length ?? 0) === 0 && <p className="bo-hint">{note}</p>}
                    <div className="bo-actions">
                      <Link href={`/don-hang/${num(o.maDonHang)}`} className="secondary bo-detail-link">
                        Xem chi tiết <ArrowUpRight size={14} aria-hidden="true" />
                      </Link>
                      {canReview && (
                        <OrderFeedback
                          orderId={num(o.maDonHang)}
                          itemId={num(o.previewItemId)}
                          reviewed={o.previewDaDanhGia === true}
                          complaintPending={
                            o.previewDaCoKhieuNai === true ||
                            o.previewCoKhieuNaiDangXuLy === true
                          }
                          itemCount={num(o.itemCount)}
                          productName={str(o.previewName) || undefined}
                          productImage={str(o.previewImage) || undefined}
                          complaintCount={complaintsByOrder.get(num(o.maDonHang))?.length ?? 0}
                          onComplaintSent={() => setComplaintVersion((v) => v + 1)}
                        />
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          className="secondary danger"
                          disabled={busy}
                          onClick={() => setPendingCancel(num(o.maDonHang))}
                        >
                          Hủy đơn hàng
                        </button>
                      )}
                      {canReorder && (
                        <button
                          type="button"
                          className="secondary"
                          disabled={loadingOrderId === num(o.maDonHang) || executing}
                          onClick={() => startReorder(num(o.maDonHang))}
                          style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                        >
                          <RotateCcw size={14} />
                          {loadingOrderId === num(o.maDonHang) ? "Đang xử lý…" : "Mua lại"}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}</PaginatedList>)}
          </ul>
        )}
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
