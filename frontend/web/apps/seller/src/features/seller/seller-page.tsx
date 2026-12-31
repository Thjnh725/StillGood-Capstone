import { SellerPageHeader } from "../../components/ui/seller-page-header";
"use client";
import { useState } from "react";
import { createPortal } from "react-dom";
import { ProductLotFormPage } from "./product-lot-form-page";
import { SellerMessagesPanel } from "../chat/seller-messages-panel";
import { useChatUnread } from "../chat/use-chat-unread";
import { useComplaintCount } from "../../../../../packages/shared/use-complaint-count";
import { complaintHint } from "../feedback/feedback-api";
import { OrderDetailPage } from "../orders/order-detail-page";
import { SellerComplaintsPanel } from "./seller-complaints-panel";
import { SellerLotsPanel } from "./seller-lots-panel";
import { SellerOnboarding } from "./seller-onboarding";
import { SellerApplicationStatus } from "./seller-application-status";
import { SellerOverviewPanel } from "./seller-overview-panel";
import { SellerProductsPanel } from "./seller-products-panel";
import { SellerRevenuePanel } from "./seller-revenue-panel";
import { SellerReviewsPanel } from "./seller-reviews-panel";
import { SellerStoresPanel } from "./seller-stores-panel";
import { SellerWalletPanel } from "./seller-wallet-panel";
import { SellerVouchersPanel } from "./seller-vouchers-panel";
import { FinanceGuide } from "@stillgood/shared/business-analytics";

import {
  ArrowLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Bell,
  ChevronDown,
  Clock,
  LayoutDashboard,
  Leaf,
  LogOut,
  MessageCircle,
  Package,
  Plus,
  ReceiptText,
  RefreshCw,
  Settings,
  Star,
  Tag,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { BrandMark } from "../../components/ui/brand-mark";
import { Empty } from "../../components/ui/empty";
import { ApplicationLoadState } from "../../components/ui/application-load-state";
import { sessionIdentity } from "../../lib/session-identity";
import { AuthGate } from "../auth/auth-gate";
import { NotificationBell } from "../notifications/notification-bell";
import {
  SellerNotificationsProvider,
  useSellerNotifications,
} from "../notifications/seller-notifications-context";
import { SellerNotificationsPage } from "../notifications/seller-notifications-page";
import { OrderTable } from "../orders/order-table";
import { useMarketplace } from "../shared/marketplace-provider";
import { label, num, raw, send, setSession, str } from "../../lib/api";

const SELLER_PAGE_HEADERS: Record<string, { title: string; description: string }> = {
  overview: { title: "Tổng quan", description: "Theo dõi hoạt động kinh doanh và các công việc cần xử lý của cửa hàng." },
  products: { title: "Sản phẩm", description: "Quản lý danh mục, thông tin và trạng thái bán của sản phẩm." },
  lots: { title: "Lô hàng", description: "Quản lý tồn kho, hạn sử dụng và giá bán theo từng lô hàng." },
  orders: { title: "Đơn hàng", description: "Theo dõi và xử lý đơn giao hàng, nhận tại cửa hàng và hoàn hàng." },
  messages: { title: "Tin nhắn", description: "Trao đổi và hỗ trợ khách hàng của cửa hàng." },
  finance: { title: "Tài chính", description: "Theo dõi doanh thu, số dư ví và lịch sử giao dịch của cửa hàng." },
  complaints: { title: "Khiếu nại", description: "Theo dõi và xử lý các khiếu nại của khách hàng." },
  stores: { title: "Cửa hàng", description: "Quản lý thông tin và trạng thái hoạt động của các cửa hàng." },
};

export function SellerPage() {
  const { session } = useMarketplace();
  return (
    <SellerNotificationsProvider key={sessionIdentity(session)}>
      <SellerPageContent />
    </SellerNotificationsProvider>
  );
}

function SellerPageContent() {
  const notifications = useSellerNotifications();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarTooltip, setSidebarTooltip] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);
  function showSidebarTooltip(element: HTMLElement, text: string) {
    if (!sidebarCollapsed) return;
    const rect = element.getBoundingClientRect();
    setSidebarTooltip({
      text,
      x: rect.right + 10,
      y: rect.top + rect.height / 2,
    });
  }

  const {
    seller,
    session,
    sellerRegistrationNeeded,
    sellerAccessError,
    setSellerAccessError,
    setSellerAccessRetry,
    sellerTab,
    hasSellerStore,
    sellerStoresLoaded,
    setSellerTab,
    setLotProductFilter,
    setLotFocusId, setLotExpiryFilter,
    sellerStores: stores,
    dashboard,
    modal,
    setModal,
    editingProductId,
    setEditingProductId,
    setNewLotProductId,
    profile,
    orderDetail,
    setOrderDetail,
    goBack,
    updateSession,
    busy,
    perform,
    setOrders,
    setProfile,
    refreshPrivate,
    error,
  } = useMarketplace();
  const sellerStatus = str(profile.trangThaiXetDuyet);
  const unreadMessages = useChatUnread(session);
  const complaintCount = useComplaintCount(session?.role === "Seller" ? session : null, (row) => Boolean(complaintHint(row, "Seller")), sellerTab);
  const editingProductForm = modal === "product" || modal === "lot";
  const viewingOrder = !editingProductForm && !!orderDetail;
  function closeProductForm() {
    setEditingProductId(0);
    setNewLotProductId(0);
    setModal(null);
  }
  function logout() {
    perform(async () => {
      await send("/api/auth/logout", "POST", {});
      setSession(null);
      updateSession(null);
      setOrders([]);
      setProfile({});
    });
  }
  if (seller && (sellerStatus !== "APPROVED" || !stores.some((store) => store.status === "APPROVED"))) {
    if (!sellerStatus || !sellerStoresLoaded) {
      return (
        <main className="app-main-centered status-page-centered">
          <div className="application-status-container status-loading-container">
            <div className="status-top-bar">
              <span className="brand-badge">StillGood · Kênh người bán</span>
              <button
                type="button"
                className="btn-subtle-logout"
                onClick={logout}
                title="Đăng xuất khỏi tài khoản"
              >
                <LogOut size={14} />
                <span>Đăng xuất</span>
              </button>
            </div>
            <div className="status-card status-loading-card" role="status" aria-live="polite">
              <div className="status-loading-icon-wrap">
                <span className="status-loading-pulse-ring" aria-hidden="true" />
                <BrandMark />
              </div>
              <h2 className="status-loading-title">Đang kiểm tra hồ sơ người bán</h2>
              <p className="status-loading-desc">
                Hệ thống đang đồng bộ dữ liệu cửa hàng và kiểm tra trạng thái phê duyệt tài khoản của bạn. Vui lòng đợi trong giây lát…
              </p>
              <div className="status-loading-progress-bar" aria-hidden="true">
                <div className="status-loading-progress-indeterminate" />
              </div>
              {error ? (
                <div className="error-banner status-loading-error" role="alert">
                  <TriangleAlert size={16} />
                  <span>{error}</span>
                </div>
              ) : null}
              <div className="status-loading-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => perform(async () => { await refreshPrivate(); })}
                  disabled={busy}
                >
                  <RefreshCw size={15} className={busy ? "spin" : ""} />
                  <span>{busy ? "Đang tải…" : "Tải lại"}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={logout}
                >
                  Đăng nhập tài khoản khác
                </button>
              </div>
            </div>
          </div>
        </main>
      );
    }
    const reviewStore = stores.find((store) => store.status !== "APPROVED") ?? stores[0];
    const reviewStatus = sellerStatus !== "APPROVED" ? sellerStatus : reviewStore?.status || "PENDING";
    return (
      <main className="app-main-centered status-page-centered">
        <SellerApplicationStatus
          status={reviewStatus}
          reason={str(profile.lyDoTuChoi) || reviewStore?.rejectionReason}
          applicationData={{
            hoVaTen: str(profile.hoVaTen) || session?.fullName,
            cccd: str(profile.cccd),
            sdt: str(profile.sdt),
            email: str(profile.email),
            tenCuaHang: reviewStore?.name,
            diaChi: reviewStore?.address,
          }}
          busy={busy}
          onRefresh={() => perform(async () => { await refreshPrivate(); })}
          onResubmit={logout}
          onLogout={logout}
        />
      </main>
    );
  }
  return (
    <>
      {!seller ? (
        <div className="app-main-centered">
          {!session || !["Buyer", "Seller"].includes(session.role) ? (
            <AuthGate />
          ) : sellerAccessError ? (
            <div className="empty">
              <p role="alert" className="warning">
                {sellerAccessError}
              </p>
              <button
                className="primary"
                onClick={() => {
                  setSellerAccessError("");
                  setSellerAccessRetry((n) => n + 1);
                }}
              >
                Thử lại
              </button>
            </div>
          ) : sellerRegistrationNeeded ? (
            <SellerOnboarding />
          ) : (
            <ApplicationLoadState variant="access" />
          )}
        </div>
      ) : (
        <div
          className={
            sidebarCollapsed ? "seller-shell sidebar-collapsed" : "seller-shell"
          }
        >
          <header className="seller-topbar">
            <span className="app-logo">
              <BrandMark />
              <span>StillGood</span>
            </span>
            <div className="seller-topbar-actions">
              <NotificationBell />
              <span className="seller-topbar-user">
                <span className="seller-topbar-avatar">
                  {(session?.fullName || "?").slice(0, 1).toUpperCase()}
                </span>
                <span>
                  <b>{session?.fullName}</b>
                  <small>Người bán</small>
                </span>
                <ChevronDown size={14} aria-hidden="true" />
              </span>
            </div>
          </header>
          <div className="seller-layout">
            <aside
              className="seller-sidebar"
              id="seller-sidebar"
              aria-label="Điều hướng người bán"
              onScroll={() => setSidebarTooltip(null)}
            >
              <div className="sidebar-controls">
                <button
                  className="icon-button sidebar-toggle"
                  type="button"
                  aria-label={
                    sidebarCollapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"
                  }
                  title={
                    sidebarCollapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"
                  }
                  aria-expanded={!sidebarCollapsed}
                  aria-controls="seller-sidebar"
                  onClick={() => {
                    setSidebarTooltip(null);
                    setSidebarCollapsed((value) => !value);
                  }}
                >
                  {sidebarCollapsed ? (
                    <PanelLeftOpen size={20} />
                  ) : (
                    <PanelLeftClose size={20} />
                  )}
                  <span>{sidebarCollapsed ? "Mở menu" : "Thu gọn"}</span>
                </button>
              </div>

              <span className="eyebrow">KHÔNG GIAN NGƯỜI BÁN</span>
              <h2>Cửa hàng của tôi</h2>
              {[
                {
                  id: "overview",
                  text: "Tổng quan",
                  icon: LayoutDashboard,
                },
                { id: "products", text: "Sản phẩm", icon: Package },
                { id: "lots", text: "Quản lý lô hàng", icon: Clock },
                {
                  id: "orders",
                  text: "Đơn hàng",
                  icon: ReceiptText,
                  badge: num(dashboard.pending),
                },
                { id: "messages", text: "Tin nhắn", icon: MessageCircle, badge: unreadMessages },
                {
                  id: "notifications",
                  text: "Thông báo",
                  icon: Bell,
                  badge: notifications.unread,
                },
                {
                  id: "finance",
                  text: "Tài chính",
                  icon: Wallet,
                },
                {
                  id: "vouchers",
                  text: "Khuyến mãi",
                  icon: Tag,
                },
                {
                  id: "reviews",
                  text: "Đánh giá",
                  icon: Star,
                },
                {
                  id: "complaints",
                  text: "Khiếu nại",
                  icon: TriangleAlert,
                  badge: complaintCount,
                },
                {
                  id: "stores",
                  text: "Cài đặt",
                  icon: Settings,
                },
              ].map((t) => (
                <button
                  key={t.id}
                  aria-label={t.text}
                  onMouseEnter={(e) =>
                    showSidebarTooltip(e.currentTarget, t.text)
                  }
                  onMouseLeave={() => setSidebarTooltip(null)}
                  onFocus={(e) => showSidebarTooltip(e.currentTarget, t.text)}
                  onBlur={() => setSidebarTooltip(null)}
                  className={sellerTab === t.id ? "selected" : ""}
                  disabled={!hasSellerStore && t.id !== "stores"}
                  title={
                    !hasSellerStore && t.id !== "stores"
                      ? "Hãy đăng ký cửa hàng để sử dụng tính năng này"
                      : undefined
                  }
                  onClick={() => {
                    closeProductForm();
                    setOrderDetail(null);
                    setLotProductFilter(null);
                    setLotFocusId(0); setLotExpiryFilter("all");
                    setSellerTab(t.id);
                  }}
                >
                  <t.icon size={18} />
                  <span className="sidebar-label">{t.text}</span>
                  {!!t.badge && (
                    <span className="sidebar-badge" title={t.id === "orders" ? "Số đơn chờ xử lý" : undefined}>{t.badge}</span>
                  )}
                </button>
              ))}
              <div className="sidebar-tip">
                <Leaf size={22} />
                <b>Bán đúng lúc, giảm lãng phí.</b>
                <p>
                  Theo dõi hạn dùng để dành cơ hội tốt nhất cho mỗi sản phẩm.
                </p>
              </div>
              <button
                type="button"
                className="sidebar-logout"
                disabled={busy}
                onClick={logout}
              >
                <LogOut size={18} aria-hidden="true" />
                <span>
                  <b>Đăng xuất</b>
                  <small>Kết thúc phiên làm việc</small>
                </span>
              </button>
            </aside>
            <div className="seller-content">
              {(editingProductForm || viewingOrder) ? (
                <SellerPageHeader
                  title={viewingOrder ? `Đơn hàng #${num(raw(orderDetail?.order).maDonHang)}` : modal === "product" ? editingProductId ? "Sửa sản phẩm" : "Thêm sản phẩm" : "Nhập lô hàng"}
                  description={viewingOrder ? "Theo dõi thông tin và cập nhật trạng thái xử lý đơn hàng." : modal === "product" ? "Cập nhật thông tin sản phẩm của cửa hàng." : "Bổ sung tồn kho, hạn sử dụng và giá bán cho lô hàng."}
                >
                  <button type="button" className="secondary" onClick={() => goBack(viewingOrder ? () => setOrderDetail(null) : closeProductForm)}>
                    <ArrowLeft size={16} /> Quay lại
                  </button>
                </SellerPageHeader>
              ) : SELLER_PAGE_HEADERS[sellerTab] ? (
                <SellerPageHeader {...SELLER_PAGE_HEADERS[sellerTab]} />
              ) : null}
              {viewingOrder ? (
                <OrderDetailPage />
              ) : editingProductForm ? (
                <ProductLotFormPage />
              ) : (
                <>
                  {sellerStatus && sellerStatus !== "APPROVED" && (
                    <p className="warning" role="alert">
                      Hồ sơ người bán: {label[sellerStatus] || sellerStatus}
                      {!!profile.lyDoTuChoi &&
                        ` · Lý do: ${str(profile.lyDoTuChoi)}`}{" "}
                      — cửa hàng chỉ hoạt động và đăng bán được sản phẩm sau khi
                      Admin phê duyệt hồ sơ này.
                    </p>
                  )}
                  {sellerTab === "overview" && <SellerOverviewPanel />}
                  {sellerTab === "products" && <SellerProductsPanel />}
                  {sellerTab === "lots" && <SellerLotsPanel />}
                  {sellerTab === "orders" && <OrderTable />}
                  {sellerTab === "messages" && <SellerMessagesPanel />}
                  {sellerTab === "notifications" && <SellerNotificationsPage />}
                  {sellerTab === "finance" && (
                    <>
                      <SellerRevenuePanel />
                      <FinanceGuide />
                      <SellerWalletPanel />
                    </>
                  )}
                  {sellerTab === "vouchers" && <SellerVouchersPanel />}
                  {sellerTab === "reviews" && <SellerReviewsPanel />}
                  {sellerTab === "complaints" && <SellerComplaintsPanel />}
                  {sellerTab === "stores" && <SellerStoresPanel />}
                  {!stores.length && sellerTab === "overview" && (
                    <Empty
                      title="Tạo cửa hàng đầu tiên"
                      detail="Thêm thông tin cửa hàng và gửi xét duyệt để bắt đầu."
                    >
                      <button
                        className="primary"
                        onClick={() => setModal("store")}
                      >
                        Tạo cửa hàng <Plus size={17} />
                      </button>
                    </Empty>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {sidebarCollapsed &&
        sidebarTooltip &&
        createPortal(
          <div
            className="seller-sidebar-tooltip"
            role="tooltip"
            style={{ left: sidebarTooltip.x, top: sidebarTooltip.y }}
          >
            {sidebarTooltip.text}
          </div>,
          document.body,
        )}
    </>
  );
}
