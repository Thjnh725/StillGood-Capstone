"use client";
import { SellerComplaintsPanel } from "./seller-complaints-panel";
import { SellerLotsPanel } from "./seller-lots-panel";
import { SellerOnboarding } from "./seller-onboarding";
import { SellerOverviewPanel } from "./seller-overview-panel";
import { SellerProductsPanel } from "./seller-products-panel";
import { SellerRevenuePanel } from "./seller-revenue-panel";
import { SellerStoresPanel } from "./seller-stores-panel";

import {
  ChartNoAxesCombined,
  Clock,
  LayoutDashboard,
  Leaf,
  Package,
  Plus,
  ReceiptText,
  RefreshCw,
  Store as StoreIcon,
  TriangleAlert,
} from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { ApplicationLoadState } from "../../components/ui/application-load-state";
import { AuthGate } from "../auth/auth-gate";
import { OrderTable } from "../orders/order-table";
import { useMarketplace } from "../shared/marketplace-provider";
import { label, str } from "../../lib/api";

export function SellerPage() {
  const {
    seller,
    session,
    sellerRegistrationNeeded,
    sellerAccessError,
    setSellerAccessError,
    setSellerAccessRetry,
    busy,
    sellerTab,
    hasSellerStore,
    setSellerTab,
    perform,
    refreshPrivate,
    sellerStores: stores,
    sellerStore,
    setSellerStore,
    setSellerProductPage,
    setSellerProducts,
    setSellerProductTotal,
    setLots,
    setModal,
    profile,
  } = useMarketplace();
  const sellerStatus = str(profile.trangThaiXetDuyet);
  return (
    <>
      {!seller ? (
        !session ? (
          <AuthGate />
        ) : session.role !== "Buyer" ? (
          <Empty
            title="Cần tài khoản người bán"
            detail="Tài khoản nhân viên/quản trị viên không phải chủ cửa hàng. Hãy đăng nhập tài khoản đã đăng ký bán hàng."
          />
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
        )
      ) : (
        <div className="seller-layout">
          <aside className="seller-sidebar">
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
              { id: "orders", text: "Đơn hàng", icon: ReceiptText },
              {
                id: "revenue",
                text: "Doanh thu",
                icon: ChartNoAxesCombined,
              },
              {
                id: "complaints",
                text: "Khiếu nại",
                icon: TriangleAlert,
              },
              {
                id: "stores",
                text: "Thông tin cửa hàng",
                icon: StoreIcon,
              },
            ].map((t) => (
              <button
                key={t.id}
                className={sellerTab === t.id ? "selected" : ""}
                disabled={!hasSellerStore && t.id !== "stores"}
                title={
                  !hasSellerStore && t.id !== "stores"
                    ? "Hãy đăng ký cửa hàng để sử dụng tính năng này"
                    : undefined
                }
                onClick={() => setSellerTab(t.id)}
              >
                <t.icon size={18} />
                {t.text}
              </button>
            ))}
            <div className="sidebar-tip">
              <Leaf size={22} />
              <b>Bán đúng lúc, giảm lãng phí.</b>
              <p>Theo dõi hạn dùng để dành cơ hội tốt nhất cho mỗi sản phẩm.</p>
            </div>
          </aside>
          <div className="seller-content">
            <div className="section-heading">
              <div>
                <span className="eyebrow">
                  XIN CHÀO, {session?.fullName.toUpperCase()}
                </span>
                <h1>
                  {
                    (
                      {
                        overview: "Tổng quan cửa hàng",
                        products: "Quản lý sản phẩm",
                        lots: "Quản lý lô hàng",
                        orders: "Quản lý đơn hàng",
                        revenue: "Thống kê doanh thu",
                        complaints: "Khiếu nại",
                        stores: "Thông tin cửa hàng",
                      } as Record<string, string>
                    )[sellerTab]
                  }
                </h1>
              </div>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => perform(refreshPrivate)}
              >
                <RefreshCw size={16} />
                Làm mới
              </button>
            </div>
            {sellerStatus && sellerStatus !== "APPROVED" && (
              <p className="warning" role="alert">
                Hồ sơ người bán: {label[sellerStatus] || sellerStatus}
                {!!profile.lyDoTuChoi &&
                  ` · Lý do: ${str(profile.lyDoTuChoi)}`}{" "}
                — cửa hàng chỉ hoạt động và đăng bán được sản phẩm sau khi Admin
                phê duyệt hồ sơ này.
              </p>
            )}
            {hasSellerStore && (
              <label className="field store-select">
                Cửa hàng
                <select
                  value={sellerStore}
                  onChange={(e) => {
                    setSellerProductPage(1);
                    setSellerProducts([]);
                    setSellerProductTotal(0);
                    setLots([]);
                    setSellerStore(Number(e.target.value));
                  }}
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {sellerTab === "overview" && <SellerOverviewPanel />}
            {sellerTab === "products" && <SellerProductsPanel />}
            {sellerTab === "lots" && <SellerLotsPanel />}
            {sellerTab === "orders" && <OrderTable />}
            {sellerTab === "revenue" && <SellerRevenuePanel />}
            {sellerTab === "complaints" && <SellerComplaintsPanel />}
            {sellerTab === "stores" && <SellerStoresPanel />}
            {!stores.length && sellerTab === "overview" && (
              <Empty
                title="Tạo cửa hàng đầu tiên"
                detail="Thêm thông tin cửa hàng và gửi xét duyệt để bắt đầu."
              >
                <button className="primary" onClick={() => setModal("store")}>
                  Tạo cửa hàng <Plus size={17} />
                </button>
              </Empty>
            )}
          </div>
        </div>
      )}
    </>
  );
}
