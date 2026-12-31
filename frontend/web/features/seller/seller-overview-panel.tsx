"use client";
import { BusinessAnalytics } from "../../packages/shared/business-analytics";
import {
  ArrowRight,
  ChartNoAxesCombined,
  Clock,
  ReceiptText,
  TriangleAlert,
} from "lucide-react";
import { Status } from "../../components/ui/status";
import { money, num, str } from "../../lib/api";
import { OrderTable } from "../orders/order-table";
import { useMarketplace } from "../shared/marketplace-provider";
export function SellerOverviewPanel() {
  const { setSellerTab, dashboard, alerts, sellerStore, session } = useMarketplace();
  return (
    <>
      <BusinessAnalytics endpoint={sellerStore ? `/api/stores/${sellerStore}/analytics` : ""} token={session?.accessToken} refreshKey={dashboard} />
      <p>Số liệu tổng hợp toàn thời gian và cảnh báo hiện tại bên dưới không áp dụng bộ lọc phía trên.</p>
      <div className="stat-grid">
        {[
          {
            label: "Tổng đơn hàng",
            value: str(dashboard.orders) || "0",
            icon: ReceiptText,
          },
          {
            label: "Chờ xác nhận",
            value: str(dashboard.pending) || "0",
            icon: Clock,
          },
          {
            label: "Doanh thu hàng hóa",
            value: money(num(dashboard.completedRevenue)),
            icon: ChartNoAxesCombined,
          },
          {
            label: "Đơn vị đã hết hạn",
            value: str(dashboard.expiredUnits) || "0",
            icon: TriangleAlert,
          },
        ].map((s) => (
          <div className="stat-card" key={s.label}>
            <s.icon size={21} />
            <span>{s.label}</span>
            <strong>{s.value}</strong>
          </div>
        ))}
      </div>
      <section className="panel">
        <div className="section-heading compact">
          <h2>Hạn dùng cần chú ý</h2>
          <button className="text-button" onClick={() => setSellerTab("lots")}>
            Xem lô hàng <ArrowRight size={16} />
          </button>
        </div>
        {alerts.slice(0, 5).map((a) => (
          <div className="address" key={num(a.maCanhBao)}>
            <TriangleAlert size={20} />
            <div>
              <b>{str(a.noiDung)}</b>
              <p>
                Lô #{str(a.maLo)} · còn {str(a.soNgayConLai)} ngày
              </p>
            </div>
            <Status value={str(a.loaiCanhBao)} />
          </div>
        ))}
        {!alerts.length && (
          <p>Chưa có cảnh báo hạn dùng. Quét lô hàng để cập nhật.</p>
        )}
      </section>
      <h2 className="subheading">Đơn hàng gần đây</h2>
      <OrderTable />
    </>
  );
}
