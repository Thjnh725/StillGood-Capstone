"use client";
import { useEffect, useState } from "react";
import {
  TrendingUp,
  RefreshCw,
  CalendarDays,
  Info,
  ChevronDown,
  Coins,
  ShoppingBag,
  CheckCircle2,
  XCircle,
  PackageCheck,
  Receipt,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Sparkles,
} from "lucide-react";
import { request, raw, list, num, str, money, type Raw } from "./api";
import { analyticsRange, growth } from "./analytics-range";
import { VnDateField } from "./vn-date-field";
import "./business-analytics.css";

const metrics = [
  ["revenue", "Doanh thu trong kỳ"],
  ["orders", "Đơn đặt trong kỳ"],
  ["completed", "Đơn hoàn thành trong kỳ"],
  ["cancelled", "Đơn hủy trong kỳ"],
  ["units", "Sản phẩm đã bán (ròng)"],
  ["average", "Giá trị đơn trung bình"],
] as const;

const metricConfig: Record<
  string,
  {
    label: string;
    icon: typeof Coins;
    tone: "emerald" | "blue" | "teal" | "rose" | "purple" | "amber";
    format: "money" | "number";
    tooltip: string;
  }
> = {
  revenue: {
    label: "Doanh thu trong kỳ",
    icon: Coins,
    tone: "emerald",
    format: "money",
    tooltip:
      "Tổng giá trị bán hàng từ các đơn đã thanh toán và hoàn thành trong kỳ, sau khi trừ giảm giá của người bán và hoàn tiền. Không gồm phí vận chuyển và chưa trừ hoa hồng sàn.",
  },
  orders: {
    label: "Đơn đặt trong kỳ",
    icon: ShoppingBag,
    tone: "blue",
    format: "number",
    tooltip:
      "Tổng số đơn hàng khách đặt trong khoảng thời gian đã chọn (tính theo ngày đặt hàng).",
  },
  completed: {
    label: "Đơn hoàn thành trong kỳ",
    icon: CheckCircle2,
    tone: "teal",
    format: "number",
    tooltip:
      "Số đơn hàng chuyển sang trạng thái Hoàn thành trong khoảng thời gian đã chọn.",
  },
  cancelled: {
    label: "Đơn hủy trong kỳ",
    icon: XCircle,
    tone: "rose",
    format: "number",
    tooltip:
      "Số đơn hàng chuyển sang trạng thái Đã hủy trong khoảng thời gian đã chọn.",
  },
  units: {
    label: "Sản phẩm đã bán (ròng)",
    icon: PackageCheck,
    tone: "purple",
    format: "number",
    tooltip:
      "Tổng số lượng sản phẩm thuộc các đơn hoàn thành trong kỳ, đã trừ số lượng sản phẩm hoàn trả/hoàn tiền.",
  },
  average: {
    label: "Giá trị đơn trung bình",
    icon: Receipt,
    tone: "amber",
    format: "money",
    tooltip:
      "Doanh thu hàng hóa chia cho số đơn hoàn thành trong kỳ (Doanh thu ÷ Đơn hoàn thành).",
  },
};

const statusMeta: Record<string, { label: string; tone: string }> = {
  PENDING_PAYMENT: { label: "Chờ thanh toán", tone: "amber" },
  PENDING_CONFIRMATION: { label: "Chờ xác nhận", tone: "amber" },
  CONFIRMED: { label: "Đã xác nhận", tone: "blue" },
  PREPARING: { label: "Đang chuẩn bị", tone: "indigo" },
  READY_FOR_DELIVERY: { label: "Chờ giao", tone: "cyan" },
  READY_FOR_PICKUP: { label: "Chờ nhận tại quầy", tone: "cyan" },
  SHIPPING: { label: "Đang giao", tone: "blue" },
  COMPLETED: { label: "Hoàn thành", tone: "emerald" },
  CANCELLED: { label: "Đã hủy", tone: "rose" },
};

function formatVnDate(dateStr?: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

function Chart({
  points,
  metric,
  title,
}: {
  points: Raw[];
  metric: string;
  title: string;
}) {
  const max = Math.max(1, ...points.map((p) => Math.abs(num(p[metric]))));
  return (
    <article className="ba-chart">
      <div className="ba-chart-header">
        <h3>{title}</h3>
        <p className="ba-legend">
          <i className={metric === "revenue" ? "dot-revenue" : "dot-orders"} />
          <span>{metric === "revenue" ? "Doanh thu hàng hóa (₫)" : "Đơn đặt"}</span>
        </p>
      </div>
      {!points.some((point) => num(point[metric]) !== 0) && (
        <p className="ba-chart-empty">
          {metric === "revenue"
            ? "Chưa có doanh thu trong kỳ này."
            : "Chưa có đơn hàng trong kỳ này."}
        </p>
      )}
      <div
        className={`ba-bars${points.some((point) => num(point[metric]) !== 0) ? "" : " ba-bars-empty"}`}
        role="list"
        aria-label={title}
      >
        {points.map((p) => {
          const val = num(p[metric]);
          const heightPercent = Math.min(
            72,
            Math.max(val > 0 ? 5 : 0, (Math.abs(val) / max) * 72),
          );
          return (
            <div
              role="listitem"
              className="ba-bar"
              key={str(p.date)}
              tabIndex={0}
            >
              <div className="ba-bar-tooltip">
                <span className="ba-bar-tooltip-date">{formatVnDate(str(p.date))}</span>
                <span className="ba-bar-tooltip-val">
                  {metric === "revenue" ? money(Math.round(val)) : `${val} đơn`}
                </span>
              </div>
              <div className="ba-bar-track">
                <i
                  className={metric === "revenue" ? "bar-fill-revenue" : "bar-fill-orders"}
                  style={{
                    height: `${heightPercent}%`,
                  }}
                />
              </div>
              <small>{str(p.date).slice(5)}</small>
            </div>
          );
        })}
      </div>
    </article>
  );
}

export function BusinessAnalytics({
  endpoint,
  token,
  refreshKey = 0,
}: {
  endpoint: string;
  token?: string;
  refreshKey?: unknown;
}) {
  const [preset, setPreset] = useState("7");
  const [range, setRange] = useState(() => analyticsRange("7"));
  const [group, setGroup] = useState("");
  const [result, setResult] = useState<{ key: string; data: Raw } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const key = `${endpoint}?from=${range.from}&to=${range.to}${group ? `&groupBy=${group}` : ""}`;
  const invalid =
    !range.from || !range.to || range.from > range.to
      ? "Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc."
      : "";

  useEffect(() => {
    if (invalid || !endpoint) return;
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    request(key, {
      signal: controller.signal,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    })
      .then((value) => {
        if (active) setResult({ key, data: raw(value) });
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Không tải được thống kê.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [key, token, invalid, endpoint, retry, refreshKey]);

  const data =
    !invalid && !loading && !error && result?.key === key ? result.data : null;
  const current = raw(data?.current),
    previous = raw(data?.previous);
  const points = list(data?.series);

  return (
    <section
      className="business-analytics"
      aria-label="Phân tích kinh doanh theo thời gian"
      aria-busy={loading}
    >
      <div className="ba-header">
        <div className="ba-header-left">
          <div className="ba-title-wrap">
            <span className="ba-title-icon">
              <TrendingUp size={20} />
            </span>
            <div>
              <h2 className="ba-title">Hoạt động kinh doanh</h2>
              <p className="ba-subtitle">
                Hiệu quả bán hàng, doanh thu và xu hướng đơn hàng theo thời gian
              </p>
            </div>
          </div>
        </div>
        <button
          type="button"
          className="ba-refresh-btn"
          onClick={() => setRetry((v) => v + 1)}
          disabled={loading}
          title="Tải lại dữ liệu thống kê"
        >
          <RefreshCw size={14} className={loading ? "ba-spinning" : ""} />
          <span>{loading ? "Đang tải…" : "Làm mới"}</span>
        </button>
      </div>

      <div className="ba-filters-bar">
        <div className="ba-filters">
          <label className="ba-filter-field">
            <span className="ba-filter-label">Khoảng thời gian</span>
            <select
              className="ba-filter-select"
              value={preset}
              onChange={(e) => {
                setPreset(e.target.value);
                if (e.target.value !== "custom")
                  setRange(analyticsRange(e.target.value));
              }}
            >
              {[
                ["today", "Hôm nay"],
                ["yesterday", "Hôm qua"],
                ["7", "7 ngày gần nhất"],
                ["30", "30 ngày gần nhất"],
                ["month", "Tháng này"],
                ["lastMonth", "Tháng trước"],
                ["custom", "Tùy chỉnh ngày…"],
              ].map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="ba-filter-field">
            <span className="ba-filter-label">Từ ngày</span>
            <VnDateField
              label="Từ ngày"
              className="ba-filter-input"
              value={range.from}
              onChange={(value) => {
                setPreset("custom");
                setRange((r) => ({ ...r, from: value }));
              }}
            />
          </label>
          <label className="ba-filter-field">
            <span className="ba-filter-label">Đến ngày</span>
            <VnDateField
              label="Đến ngày"
              className="ba-filter-input"
              value={range.to}
              min={range.from}
              onChange={(value) => {
                setPreset("custom");
                setRange((r) => ({ ...r, to: value }));
              }}
            />
          </label>
          <label className="ba-filter-field">
            <span className="ba-filter-label">Nhóm theo</span>
            <select
              className="ba-filter-select"
              value={group}
              onChange={(e) => setGroup(e.target.value)}
            >
              <option value="">Tự động</option>
              <option value="day">Theo ngày</option>
              <option value="week">Theo tuần</option>
              <option value="month">Theo tháng</option>
            </select>
          </label>
        </div>

        {data ? (
          <div className="ba-meta-strip">
            <div className="ba-meta-item">
              <CalendarDays size={13} className="ba-meta-icon" />
              <span>
                So sánh kỳ trước:{" "}
                <strong>{formatVnDate(str(data.previousFrom))}</strong> →{" "}
                <strong>{formatVnDate(str(data.previousTo))}</strong>
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {(invalid || error) && (
        <div className="ba-error-box" role="alert">
          <span>{invalid || error}</span>
          {!invalid && (
            <button
              type="button"
              className="ba-retry-btn"
              onClick={() => setRetry((v) => v + 1)}
            >
              Thử lại
            </button>
          )}
        </div>
      )}

      {loading && (
        <div className="ba-loading-state" role="status">
          <RefreshCw size={18} className="ba-spinning" />
          <span>Đang tải số liệu thống kê…</span>
        </div>
      )}

      {data && (
        <>
          <div className="ba-metrics">
            {metrics.map(([field]) => {
              const cfg = metricConfig[field];
              const Icon = cfg.icon;
              const val = num(current[field]);
              const change = growth(val, num(previous[field]));
              return (
                <article className={`ba-kpi-card tone-${cfg.tone}`} key={field}>
                  <div className="ba-kpi-head">
                    <div className="ba-kpi-label-wrap">
                      <span className="ba-kpi-label">{cfg.label}</span>
                      <div className="ba-kpi-info-trigger" tabIndex={0} role="tooltip" aria-label={cfg.tooltip}>
                        <Info size={12} className="ba-kpi-info-icon" />
                        <div className="ba-kpi-popover">{cfg.tooltip}</div>
                      </div>
                    </div>
                    <div className={`ba-kpi-icon-wrap tone-${cfg.tone}`}>
                      <Icon size={16} />
                    </div>
                  </div>
                  <strong className="ba-kpi-val">
                    {cfg.format === "money"
                      ? money(Math.round(val))
                      : val.toLocaleString("vi-VN")}
                  </strong>
                  <div className="ba-kpi-footer">
                    {change === null ? (
                      <span className="ba-trend-pill neutral">
                        <Sparkles size={11} />
                        <span>Phát sinh mới</span>
                        <small className="ba-trend-sub">kỳ trước: 0</small>
                      </span>
                    ) : change > 0 ? (
                      <span className={`ba-trend-pill ${field === "cancelled" ? "down" : "up"}`}>
                        <ArrowUpRight size={12} />
                        <span>+{change.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%</span>
                        <small className="ba-trend-sub">so với kỳ trước</small>
                      </span>
                    ) : change < 0 ? (
                      <span className={`ba-trend-pill ${field === "cancelled" ? "up" : "down"}`}>
                        <ArrowDownRight size={12} />
                        <span>{change.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%</span>
                        <small className="ba-trend-sub">so với kỳ trước</small>
                      </span>
                    ) : (
                      <span className="ba-trend-pill same">
                        <Minus size={11} />
                        <span>0%</span>
                        <small className="ba-trend-sub">không đổi</small>
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {!num(current.orders) &&
            !num(current.completed) &&
            !num(current.cancelled) && (
              <p className="ba-no-data" role="status">
                Không phát sinh đơn hàng hay doanh thu trong khoảng thời gian đã chọn.
              </p>
            )}

          <div className="ba-charts">
            <Chart
              points={points}
              metric="revenue"
              title="Doanh thu theo thời gian"
            />
            <Chart
              points={points}
              metric="orders"
              title="Đơn hàng theo thời gian"
            />
          </div>

          <div className="ba-charts">
            <article className="ba-chart">
              <div className="ba-chart-header">
                <h3>Phân bổ trạng thái đơn đặt trong kỳ</h3>
              </div>
              <div className="ba-status-list">
                {list(data.statuses).map((s) => {
                  const meta = statusMeta[str(s.status)] || { label: str(s.status), tone: "slate" };
                  const count = num(s.count);
                  const total = Math.max(1, num(current.orders));
                  const pct = Math.round((count / total) * 100);
                  return (
                    <div className="ba-status-row" key={str(s.status)}>
                      <div className="ba-status-label-wrap">
                        <span className={`ba-status-badge tone-${meta.tone}`}>
                          {meta.label}
                        </span>
                      </div>
                      <div className="ba-status-bar-track">
                        <div
                          className={`ba-status-bar-fill tone-${meta.tone}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="ba-status-count">
                        <b>{count}</b>
                        <small className="text-muted">({pct}%)</small>
                      </div>
                    </div>
                  );
                })}
              </div>
              {!list(data.statuses).length && (
                <p className="ba-empty-note">Chưa có đơn hàng trong kỳ.</p>
              )}
            </article>

            <article className="ba-chart">
              <div className="ba-chart-header">
                <h3>10 sản phẩm bán chạy nhất trong kỳ</h3>
              </div>
              <ol className="ba-top-products-list">
                {list(data.topProducts).map((p, idx) => (
                  <li className="ba-top-product-item" key={str(p.productId)}>
                    <span className={`ba-rank-badge rank-${idx + 1}`}>
                      {idx + 1}
                    </span>
                    <span className="ba-top-product-name" title={str(p.name)}>
                      {str(p.name)}
                    </span>
                    <span className="ba-top-product-units">
                      <b>{num(p.units).toLocaleString("vi-VN")}</b> sản phẩm
                    </span>
                  </li>
                ))}
              </ol>
              {!list(data.topProducts).length && (
                <p className="ba-empty-note">Chưa có sản phẩm bán được trong kỳ.</p>
              )}
            </article>
          </div>
        </>
      )}
    </section>
  );
}

export function FinanceGuide() {
  return (
    <div className="ba-finance-guide">
      <div className="ba-finance-guide-header">
        <span className="ba-finance-guide-title">
          <Info size={14} className="ba-info-icon" />
          <span>Phân biệt Doanh thu hàng hóa và Tiền trong ví</span>
        </span>
        <span className="ba-finance-guide-badge">Quy chuẩn tài chính</span>
      </div>
      <div className="ba-finance-guide-grid">
        <div className="ba-finance-col">
          <span className="ba-f-tag rev">Doanh thu hàng hóa</span>
          <p>
            Tổng giá trị các đơn hoàn thành trong kỳ (sau trừ giảm giá của shop & hoàn tiền). Đây là chỉ số hiệu quả kinh doanh, chưa phải tiền thực nhận.
          </p>
        </div>
        <div className="ba-finance-col">
          <span className="ba-f-tag hold">Tiền đang tạm giữ</span>
          <p>
            Tiền bán hàng của các đơn mới hoàn thành, giữ 7 ngày theo quy định để chờ khách nhận hàng và xử lý khiếu nại (nếu có).
          </p>
        </div>
        <div className="ba-finance-col">
          <span className="ba-f-tag avail">Số dư khả dụng</span>
          <p>
            Số tiền người bán có thể yêu cầu rút về ngân hàng sau khi trừ phí hoa hồng sàn và hết thời hạn tạm giữ 7 ngày.
          </p>
        </div>
        <div className="ba-finance-col">
          <span className="ba-f-tag paid">Tiền đã rút</span>
          <p>
            Tổng các khoản tiền người bán đã yêu cầu rút và được sàn giải ngân thành công về tài khoản ngân hàng liên kết.
          </p>
        </div>
      </div>
      <div className="ba-finance-guide-tip">
        <strong>Vì sao doanh thu khác số tiền được rút?</strong> Doanh thu phản ánh tiền hàng bán ra; tiền thực nhận trong ví sẽ khác do được trừ phí hoa hồng sàn và phải trải qua 7 ngày tạm giữ trước khi chuyển sang số dư khả dụng. Phí vận chuyển do đối tác giao nhận thu, không thuộc doanh thu của người bán.
      </div>
    </div>
  );
}
