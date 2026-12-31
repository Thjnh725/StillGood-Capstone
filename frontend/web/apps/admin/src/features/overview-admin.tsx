import { useEffect, useState } from "react";
import { BusinessAnalytics } from "@stillgood/shared/business-analytics";
import "./dashboard-template.css";
import {
  Banknote,
  Clock3,
  ClipboardList,
  Landmark,
  LayoutDashboard,
  MessageSquareWarning,
  PackageCheck,
  RefreshCw,
  Store,
  UserCheck,
  Wallet,
  Info,
  BarChart3,
} from "lucide-react";
import {
  list,
  money,
  num,
  raw,
  request,
  str,
  type Raw,
} from "@stillgood/shared/api";
import { DashboardSkeleton } from "./dashboard-skeleton";
import { StoreFinanceSection } from "./store-finance-summary";

export function OverviewAdmin({
  onViewStoreFinance,
  onNavigate,
}: {
  onViewStoreFinance?: (storeId: number) => void;
  onNavigate?: (
    tab:
      | "stores"
      | "sellers"
      | "carriers"
      | "withdrawals"
      | "complaints"
      | "ledger",
  ) => void;
} = {}) {
  const [data, setData] = useState<Raw | null>(null);
  const [stores, setStores] = useState<Raw[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [financeLoading, setFinanceLoading] = useState(true);
  const [financeError, setFinanceError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    request("/api/admin/overview")
      .then((overview) => {
        if (active) {
          setData(raw(overview));
          setError("");
        }
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Không tải được thống kê.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    setFinanceLoading(true);
    setFinanceError("");
    request("/api/admin/stores-finance")
      .then((finance) => {
        if (active) setStores(list(finance));
      })
      .catch((e) => {
        if (active)
          setFinanceError(
            e instanceof Error
              ? e.message
              : "Không tải được tài chính cửa hàng.",
          );
      })
      .finally(() => {
        if (active) setFinanceLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);
  const topStores = data ? list(data.topCuaHang30Ngay).slice(0, 5) : [];
  const pendingRisk = data
    ? num(data.soYeuCauRutTienChoDuyet) +
      num(data.soKhieuNaiDangMo) +
      num(data.soBaoCaoDanhGiaCho)
    : 0;
  return (
    <section className="review-section admin-template-dashboard">
      <header className="review-head">
        <div>
          <h2>
            <LayoutDashboard size={22} />
            Tổng quan hệ thống
          </h2>
        </div>
        <div className="review-head-actions">
          <span
            className="template-scope"
            title="Tiền khách trả tính trên đơn hoàn thành, gồm phí vận chuyển. Tổng đơn và số dư ví là số hiện tại; doanh số, hoa hồng dùng 30 ngày qua."
          >
            <Info size={14} /> Toàn sàn · 30 ngày qua
          </span>
          <button
            className="secondary"
            disabled={loading || financeLoading}
            onClick={() => setVersion((v) => v + 1)}
          >
            <RefreshCw size={16} className={loading ? "spin" : undefined} />
            Làm mới
          </button>
        </div>
      </header>
      <BusinessAnalytics endpoint="/api/admin/analytics" refreshKey={version} />
      <p>Số liệu vận hành và tài chính bên dưới giữ phạm vi riêng: toàn thời gian, 30 ngày hoặc số dư hiện tại theo nhãn; không áp dụng bộ lọc phía trên.</p>
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {!data && loading ? (
        <DashboardSkeleton />
      ) : (
        data && (
          <>
            <div className="template-metrics">
              <article>
                <div>
                  <span>Tổng đơn hàng</span>
                  <strong>{num(data.tongDonHang)}</strong>
                  <small>
                    30 ngày: {num(data.don30Ngay)} đơn ·{" "}
                    {num(data.donHoanThanh)} hoàn thành toàn thời gian
                  </small>
                </div>
                <ClipboardList />
              </article>
              <article>
                <div>
                  <span>Doanh số khách trả</span>
                  <strong className="metric-money">{money(num(data.doanhThu30Ngay))}</strong>
                  <small title="Hoa hồng lấy từ các bút toán đã ghi nhận trong sổ cái nền tảng, không tính ước lượng từ tổng tiền đơn hàng.">
                    Hoa hồng đã ghi sổ: {money(num(data.hoaHong30Ngay))} · 30 ngày
                  </small>
                </div>
                <Banknote />
              </article>
              <article>
                <div>
                  <span>Mạng lưới điểm bán</span>
                  <strong>
                    {num(data.soCuaHangHoatDong)} <em>đang hoạt động</em>
                  </strong>
                  <small>{num(data.soNguoiBanChoDuyet)} hồ sơ chờ duyệt</small>
                </div>
                <Store />
              </article>
              <article>
                <div>
                  <span>Cần xử lý</span>
                  <strong>
                    {pendingRisk}{" "}
                    <em>
                      {pendingRisk ? "yêu cầu / phản ánh" : "chưa có yêu cầu"}
                    </em>
                  </strong>
                  <small>
                    {num(data.soKhieuNaiDangMo)} khiếu nại ·{" "}
                    {num(data.soYeuCauRutTienChoDuyet)} rút tiền chờ
                  </small>
                </div>
                <MessageSquareWarning />
              </article>
            </div>
            <div className="template-analysis-grid">
              <section className="template-panel template-chart">
                <header>
                  <h3>Top 5 cửa hàng theo doanh số</h3>
                  <p>
                    Tiền khách đã trả trên đơn hoàn thành trong 30 ngày, gồm phí
                    vận chuyển
                  </p>
                </header>
                <div className="template-legend">
                  <span>
                    <i /> Doanh số thực tế
                  </span>
                  <span>
                    Hiển thị {topStores.length} cửa hàng dẫn đầu
                  </span>
                </div>
                {topStores.length ? (
                  <div className="template-store-bars">
                    {topStores.map((store) => (
                      <div key={num(store.maCuaHang)}>
                        <div>
                          <span>
                            {str(store.tenCuaHang) ||
                              `Cửa hàng #${num(store.maCuaHang)}`}
                          </span>
                          <b>{money(num(store.doanhThu))}</b>
                        </div>
                        <meter
                          min={0}
                          max={Math.max(
                            1,
                            ...topStores.map((s) => num(s.doanhThu)),
                          )}
                          value={Math.max(0, num(store.doanhThu))}
                          aria-label={str(store.tenCuaHang)}
                        />
                        <small>{num(store.soDon)} đơn hoàn thành</small>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="template-chart-empty">
                    <BarChart3 size={40} />
                    <b>Chưa có doanh số trong kỳ</b>
                    <span>
                      Biểu đồ sẽ xuất hiện khi có đơn hàng hoàn thành.
                    </span>
                  </div>
                )}
                <footer>
                  <span>
                    Doanh số 30 ngày: <b>{money(num(data.doanhThu30Ngay))}</b>
                  </span>
                  <a href="#admin-store-finance">Xem tất cả cửa hàng →</a>
                </footer>
              </section>
              <section className="template-panel template-finance">
                <header>
                  <h3>Cơ cấu tài chính sàn</h3>
                  <p>Giao dịch 30 ngày · Số dư ví hiện tại</p>
                </header>
                <div className="template-finance-item">
                  <span>
                    Tổng doanh thu toàn thời gian{" "}
                    <b>{money(num(data.tongDoanhThu))}</b>
                  </span>
                </div>
                <div className="template-finance-item">
                  <span>
                    Doanh số khách trả <b>{money(num(data.doanhThu30Ngay))}</b>
                  </span>
                  <small>Đơn hoàn thành, gồm phí vận chuyển</small>
                </div>
                <div className="template-finance-item">
                  <span>
                    Hoa hồng nền tảng <b>{money(num(data.hoaHong30Ngay))}</b>
                  </span>
                  <small>Hoa hồng sàn thu trong 30 ngày</small>
                </div>
                <div className="template-finance-item">
                  <span>
                    Số dư ví đang giữ{" "}
                    <b>{money(num(data.tongSoDuTamGiuToanSan))}</b>
                  </span>
                  <small>Số dư tạm giữ hiện tại toàn sàn</small>
                </div>
                <div className="template-finance-item">
                  <span>
                    Số dư khả dụng{" "}
                    <b>{money(num(data.tongSoDuKhaDungToanSan))}</b>
                  </span>
                  <small>Tổng khả dụng hiện tại toàn sàn</small>
                </div>
                <footer>
                  <span>Chi tiết giao dịch</span>
                  <button onClick={() => onNavigate?.("ledger")}>
                    Tài chính →
                  </button>
                </footer>
              </section>
            </div>
            <div className="template-bottom-grid">
              <section className="template-panel">
                <header>
                  <h3>Vận hành &amp; hệ thống cửa hàng</h3>
                  <p>Trạng thái hoạt động và hồ sơ xét duyệt</p>
                </header>
                <button
                  className="template-operation-row"
                  onClick={() => onNavigate?.("stores")}
                >
                  <Store />
                  <span>
                    <b>Cửa hàng đang hoạt động</b>
                    <small>Theo trạng thái cửa hàng hiện tại</small>
                  </span>
                  <strong>{num(data.soCuaHangHoatDong)}</strong>
                </button>
                <button
                  className="template-operation-row"
                  onClick={() => onNavigate?.("stores")}
                >
                  <Store />
                  <span>
                    <b>Đăng ký cửa hàng chờ duyệt</b>
                  </span>
                  <strong>{num(data.soCuaHangChoDuyet)}</strong>
                </button>
                <button
                  className="template-operation-row"
                  onClick={() => onNavigate?.("sellers")}
                >
                  <UserCheck />
                  <span>
                    <b>Hồ sơ người bán</b>
                    <small>Kiểm tra giấy tờ và thông tin đăng ký</small>
                  </span>
                  <strong>{num(data.soNguoiBanChoDuyet)} chờ</strong>
                </button>
              </section>
              <section className="template-panel">
                <header>
                  <h3>Trung tâm xử lý &amp; cảnh báo</h3>
                  <p>
                    {pendingRisk
                      ? `${pendingRisk} yêu cầu / phản ánh đang chờ xử lý`
                      : "Không có yêu cầu đang chờ trong các nhóm dưới đây"}
                  </p>
                </header>
                {(
                  [
                    {
                      tab: "withdrawals",
                      icon: Wallet,
                      title: "Yêu cầu rút tiền",
                      count: num(data.soYeuCauRutTienChoDuyet),
                    },
                    {
                      tab: "complaints",
                      icon: MessageSquareWarning,
                      title: "Khiếu nại đang mở",
                      count: num(data.soKhieuNaiDangMo),
                    },
                  ] as const
                ).map((row) => (
                  <button
                    className="template-operation-row template-risk-row"
                    key={row.tab}
                    onClick={() => onNavigate?.(row.tab)}
                  >
                    <row.icon />
                    <span>
                      <b>{row.title}</b>
                      <small>{row.count} đang chờ xử lý</small>
                    </span>
                    <span className="template-row-link">Kiểm tra →</span>
                  </button>
                ))}
              </section>
            </div>
            <div id="admin-store-finance" aria-busy={financeLoading}>
              {financeError ? (
                <p className="warning" role="alert">
                  {financeError}
                </p>
              ) : financeLoading ? (
                <DashboardSkeleton financeOnly />
              ) : (
                <StoreFinanceSection
                  rawStores={stores}
                  onViewStoreFinance={onViewStoreFinance}
                />
              )}
            </div>
          </>
        )
      )}
    </section>
  );
}
