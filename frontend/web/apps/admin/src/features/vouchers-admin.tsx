import { PaginatedList } from "../../../../packages/shared/paginated-list";
import { request, list, num, send, str, type Raw } from "@stillgood/shared/api";
import "./promotions/promotions.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Eye,
  Pause,
  Pencil,
  Percent,
  Play,
  Plus,
  Sparkles,
  Tag,
  Ticket,
} from "lucide-react";
import {
  EmptyState,
  ErrorState,
  HelpTip,
  KebabMenu,
  ListSkeleton,
  SearchField,
  StatusBadge,
  UsageMeter,
  type MenuItem,
} from "./promotions/promo-ui";
import { VoucherDetail } from "./promotions/voucher-detail";
import { VoucherForm } from "./promotions/voucher-form";
import {
  defaultDraft,
  draftFromRow,
  formatVnd,
  friendlyError,
  offerOfRow,
  parseApiDate,
  shortDate,
  toPayload,
  type DisplayStatus,
  type VoucherDraft,
} from "./promotions/voucher-utils";

type Tab = "ALL" | "ACTIVE" | "UPCOMING" | "ENDED" | "PAUSED";
const TABS: { id: Tab; label: string }[] = [
  { id: "ALL", label: "Tất cả" },
  { id: "ACTIVE", label: "Đang hoạt động" },
  { id: "UPCOMING", label: "Sắp diễn ra" },
  { id: "ENDED", label: "Đã hết hạn" },
  { id: "PAUSED", label: "Tạm dừng" },
];

// A voucher that ran out of uses has run its course, so it lives under "Đã hết hạn".
const tabOf = (s: string): Tab => (s === "EXHAUSTED" ? "ENDED" : (s as Tab));

function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!code || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      className={`promo-copy-btn ${copied ? "copied" : ""}`}
      title={copied ? "Đã sao chép mã!" : "Sao chép mã khuyến mãi"}
      onClick={handleCopy}
    >
      {copied ? (
        <Check size={12} aria-hidden />
      ) : (
        <Copy size={12} aria-hidden />
      )}
      <span className="sr-only">Sao chép mã</span>
    </button>
  );
}

function getPromoTimeStatus(tu: string, den: string, trangThaiHienThi: string) {
  if (trangThaiHienThi === "PAUSED")
    return { label: "Đang tạm dừng", tone: "paused" };
  const now = Date.now();
  const start = parseApiDate(tu).getTime();
  const end = parseApiDate(den).getTime();
  if (!Number.isNaN(start) && now < start) {
    const days = Math.ceil((start - now) / 86400000);
    return {
      label: days <= 1 ? "Bắt đầu hôm nay" : `Bắt đầu sau ${days} ngày`,
      tone: "upcoming",
    };
  }
  if (!Number.isNaN(end) && now > end) {
    return { label: "Đã hết hạn", tone: "ended" };
  }
  if (!Number.isNaN(end)) {
    const daysLeft = Math.ceil((end - now) / 86400000);
    return {
      label: daysLeft <= 1 ? "Hết hạn hôm nay" : `Còn ${daysLeft} ngày`,
      tone: "active",
    };
  }
  return { label: "Đang diễn ra", tone: "active" };
}

function Offer({ v }: { v: Raw }) {
  const percent = v.loaiGiam === "PHAN_TRAM";
  return (
    <div className="promo-offer-box">
      <div className={`promo-discount-badge ${percent ? "percent" : "fixed"}`}>
        <Percent size={13} aria-hidden />
        <b>
          {v.loaiUuDai === "FREESHIP"
            ? offerOfRow(v)
            : percent
              ? `Giảm ${num(v.giaTri)}%`
              : `Giảm ${formatVnd(num(v.giaTri))}`}
        </b>
      </div>
      <div className="promo-conditions-list">
        {percent && (
          <span className="promo-cond-item">
            {v.giamToiDa != null
              ? `Tối đa ${formatVnd(num(v.giamToiDa))}`
              : "Không giới hạn tối đa"}
          </span>
        )}
        <span className="promo-cond-item">
          {num(v.donToiThieu) > 0
            ? `Đơn từ ${formatVnd(num(v.donToiThieu))}`
            : "Mọi giá trị đơn"}
        </span>
      </div>
    </div>
  );
}

export function VouchersAdmin() {
  const [rows, setRows] = useState<Raw[]>([]);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [tab, setTab] = useState<Tab>("ALL");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<
    { mode: "list" } | { mode: "create" } | { mode: "edit"; row: Raw }
  >({
    mode: "list",
  });
  const [detail, setDetail] = useState<Raw | null>(null);
  const saving = useRef(false);

  useEffect(() => {
    let alive = true;
    request("/api/vouchers/mine")
      .then((v) => {
        if (!alive) return;
        setRows(list(v));
        setLoadError("");
      })
      .catch(
        (e) =>
          alive &&
          setLoadError(
            friendlyError(e, "Vui lòng kiểm tra kết nối và thử lại."),
          ),
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [version]);

  const reload = useCallback(() => {
    setLoading(true);
    setVersion((v) => v + 1);
  }, []);

  const counts = useMemo(() => {
    const c: Record<Tab, number> = {
      ALL: rows.length,
      ACTIVE: 0,
      UPCOMING: 0,
      ENDED: 0,
      PAUSED: 0,
    };
    for (const r of rows) c[tabOf(str(r.trangThaiHienThi))]++;
    return c;
  }, [rows]);

  const stats = useMemo(() => {
    let totalSubsidy = 0;
    let totalOrders = 0;
    for (const r of rows) {
      totalSubsidy += num(r.chiPhiSan);
      totalOrders += num(r.soDonDaDung);
    }
    return {
      totalSubsidy,
      totalOrders,
    };
  }, [rows]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (tab === "ALL" || tabOf(str(r.trangThaiHienThi)) === tab) &&
        (!q ||
          str(r.ma).toLowerCase().includes(q) ||
          str(r.tenChuongTrinh).toLowerCase().includes(q) ||
          str(r.moTa).toLowerCase().includes(q)),
    );
  }, [rows, tab, query]);

  async function save(draft: VoucherDraft) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setFormError("");
    try {
      if (view.mode === "edit") {
        const body = toPayload(draft, str(view.row.trangThai) || "ACTIVE");
        if (parseApiDate(str(view.row.hieuLucTu)).getTime() <= Date.now())
          body.hieuLucTu = str(view.row.hieuLucTu);
        await send(`/api/vouchers/${num(view.row.maKhuyenMai)}`, "PUT", body);
      } else {
        await send("/api/vouchers", "POST", toPayload(draft));
      }
      setView({ mode: "list" });
      reload();
    } catch (e) {
      setFormError(
        friendlyError(e, "Không thể lưu khuyến mãi lúc này. Vui lòng thử lại."),
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function toggle(row: Raw) {
    const pause = row.trangThai === "ACTIVE";
    setActionError("");
    try {
      await send(`/api/vouchers/${num(row.maKhuyenMai)}/status`, "PATCH", {
        trangThai: pause ? "INACTIVE" : "ACTIVE",
      });
      reload();
    } catch (e) {
      setActionError(
        friendlyError(
          e,
          pause
            ? "Không thể tạm dừng khuyến mãi lúc này. Vui lòng thử lại."
            : "Không thể tiếp tục khuyến mãi lúc này. Vui lòng thử lại.",
        ),
      );
    }
  }

  const openCreate = () => {
    setFormError("");
    setView({ mode: "create" });
  };
  const openEdit = (row: Raw) => {
    setFormError("");
    setDetail(null);
    setView({ mode: "edit", row });
  };

  const menuFor = (v: Raw): MenuItem[] => {
    const status = str(v.trangThaiHienThi) as DisplayStatus;
    const items: MenuItem[] = [
      {
        label: "Xem chi tiết",
        icon: <Eye size={15} aria-hidden />,
        onSelect: () => setDetail(v),
      },
      {
        label: "Chỉnh sửa",
        icon: <Pencil size={15} aria-hidden />,
        onSelect: () => openEdit(v),
      },
    ];
    if (status !== "ENDED") {
      items.push(
        v.trangThai === "ACTIVE"
          ? {
              label: "Tạm dừng",
              icon: <Pause size={15} aria-hidden />,
              onSelect: () => toggle(v),
            }
          : {
              label: "Tiếp tục",
              icon: <Play size={15} aria-hidden />,
              onSelect: () => toggle(v),
            },
      );
    }
    return items;
  };

  if (view.mode !== "list") {
    const row = view.mode === "edit" ? view.row : null;
    return (
      <VoucherForm
        initial={row ? draftFromRow(row) : defaultDraft()}
        editing={!!row}
        locked={!!row && num(row.soLuongDaDung) + num(row.soLuongDangGiu) > 0}
        started={
          !!row && parseApiDate(str(row.hieuLucTu)).getTime() <= Date.now()
        }
        busy={busy}
        error={formError}
        onSubmit={save}
        onCancel={() => {
          setFormError("");
          setView({ mode: "list" });
        }}
      />
    );
  }

  const noFilter = tab === "ALL" && !query.trim();

  return (
    <section className="promo-page promo-list">
      {/* Page Header */}
      <div className="promo-head">
        <div className="promo-head-text">
          <div className="promo-badge-tag">
            <Sparkles size={13} aria-hidden />
            <span>Quản trị chiến dịch</span>
          </div>
          <h2>Khuyến mãi toàn sàn</h2>
          <p>
            Tạo và quản lý các chương trình ưu đãi, mã giảm giá kích cầu mua sắm
            toàn hệ thống.
          </p>
        </div>
        <button className="primary promo-create-btn" onClick={openCreate}>
          <Plus size={16} aria-hidden />
          <span>Tạo khuyến mãi mới</span>
        </button>
      </div>

      {/* KPI Overview Summary Cards */}
      <div className="promo-summary-grid">
        <div
          className={`promo-kpi-card ${tab === "ALL" ? "active" : ""}`}
          onClick={() => setTab("ALL")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && setTab("ALL")}
        >
          <div className="promo-kpi-icon icon-all">
            <Tag size={19} aria-hidden />
          </div>
          <div className="promo-kpi-content">
            <span className="promo-kpi-label">Tổng khuyến mãi</span>
            <b className="promo-kpi-val">{counts.ALL}</b>
          </div>
        </div>

        <div
          className={`promo-kpi-card ${tab === "ACTIVE" ? "active" : ""}`}
          onClick={() => setTab("ACTIVE")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && setTab("ACTIVE")}
        >
          <div className="promo-kpi-icon icon-active">
            <CheckCircle2 size={19} aria-hidden />
          </div>
          <div className="promo-kpi-content">
            <span className="promo-kpi-label">Đang hoạt động</span>
            <b className="promo-kpi-val text-brand">{counts.ACTIVE}</b>
          </div>
        </div>

        <div
          className={`promo-kpi-card ${tab === "UPCOMING" ? "active" : ""}`}
          onClick={() => setTab("UPCOMING")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && setTab("UPCOMING")}
        >
          <div className="promo-kpi-icon icon-upcoming">
            <Clock size={19} aria-hidden />
          </div>
          <div className="promo-kpi-content">
            <span className="promo-kpi-label">Sắp diễn ra</span>
            <b className="promo-kpi-val text-amber">{counts.UPCOMING}</b>
          </div>
        </div>

        <div className="promo-kpi-card static">
          <div className="promo-kpi-icon icon-subsidy">
            <Coins size={19} aria-hidden />
          </div>
          <div className="promo-kpi-content">
            <span className="promo-kpi-label">Sàn đã tài trợ</span>
            <b className="promo-kpi-val text-brand">
              {formatVnd(stats.totalSubsidy)}
            </b>
            <span className="promo-kpi-sub">
              {stats.totalOrders} lượt đơn chốt
            </span>
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="promo-toolbar">
        <div
          className="promo-tabs"
          role="tablist"
          aria-label="Lọc theo trạng thái"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`promo-tab-item ${tab === t.id ? "selected" : ""}`}
              onClick={() => setTab(t.id)}
            >
              <span>{t.label}</span>
              <span className="promo-tab-counter">{counts[t.id]}</span>
            </button>
          ))}
        </div>
        <SearchField
          onSearch={setQuery}
          placeholder="Tìm theo mã hoặc tên chương trình..."
          label="Tìm khuyến mãi"
        />
      </div>

      {actionError && (
        <div className="promo-action-error" role="alert">
          {actionError}
        </div>
      )}

      {loading ? (
        <ListSkeleton />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={reload} />
      ) : !visible.length ? (
        noFilter ? (
          <EmptyState
            title="Chưa có khuyến mãi toàn sàn"
            text="Tạo chương trình ưu đãi đầu tiên để thu hút người mua sắm trên sàn StillGood."
            action={
              <button className="primary" onClick={openCreate}>
                <Plus size={16} aria-hidden /> Tạo khuyến mãi
              </button>
            }
          />
        ) : (
          <EmptyState
            title="Không có khuyến mãi phù hợp"
            text="Thử đổi từ khóa hoặc chọn trạng thái khác."
            action={
              <button
                className="secondary"
                onClick={() => {
                  setTab("ALL");
                  setQuery("");
                }}
              >
                Xem tất cả
              </button>
            }
          />
        )
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="promo-table-wrap">
            <table className="promo-table">
              <thead>
                <tr>
                  <th scope="col" style={{ width: "24%" }}>
                    Mã & Chương trình
                  </th>
                  <th scope="col" style={{ width: "20%" }}>
                    Mức ưu đãi
                  </th>
                  <th scope="col" style={{ width: "18%" }}>
                    Thời gian áp dụng
                  </th>
                  <th scope="col" style={{ width: "14%" }}>
                    Sử dụng
                  </th>
                  <th scope="col" style={{ width: "12%" }}>
                    Chi phí sàn{" "}
                    <HelpTip text="Chi phí tài trợ sau khi trừ khoản khuyến mãi thực tế đã thu hồi khi hoàn tiền thành công." />
                  </th>
                  <th scope="col" style={{ width: "12%" }}>
                    Trạng thái
                  </th>
                  <th scope="col" style={{ width: "4%" }}>
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {(<PaginatedList items={visible} table>{(pageItems) => pageItems.map((v) => {
                  const timeStatus = getPromoTimeStatus(
                    str(v.hieuLucTu),
                    str(v.hieuLucDen),
                    str(v.trangThaiHienThi),
                  );
                  return (
                    <tr key={num(v.maKhuyenMai)} className="promo-tr">
                      {/* Column 1: Mã & Chương trình */}
                      <td className="promo-td-main">
                        <div className="promo-program-cell">
                          <div className="promo-ticket-chip">
                            <Ticket
                              size={13}
                              className="promo-ticket-icon"
                              aria-hidden
                            />
                            <b className="promo-code-text">{str(v.ma)}</b>
                            <CopyCodeButton code={str(v.ma)} />
                          </div>
                          <div
                            className="promo-name-title"
                            title={str(v.tenChuongTrinh)}
                          >
                            {str(v.tenChuongTrinh) || "Chương trình ưu đãi"}
                          </div>
                          <div className="promo-scope-tags">
                            <span className="promo-tag-pill scope">
                              Toàn sàn
                            </span>
                            <span className="promo-tag-pill funding">
                              {str(v.nguonTaiTro) === "SELLER"
                                ? "Người bán"
                                : str(v.nguonTaiTro) === "SHARED"
                                  ? `Sàn + Shop (${100 - num(v.tyLeNguoiBanChiu)}%)`
                                  : "Sàn 100%"}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Column 2: Mức ưu đãi */}
                      <td>
                        <Offer v={v} />
                      </td>

                      {/* Column 3: Thời gian áp dụng */}
                      <td>
                        <div className="promo-when-cell">
                          <div className="promo-date-badge">
                            <Calendar size={13} aria-hidden />
                            <span>{shortDate(str(v.hieuLucTu))}</span>
                            <span className="promo-date-arrow">→</span>
                            <span>{shortDate(str(v.hieuLucDen))}</span>
                          </div>
                          <div
                            className={`promo-time-status ${timeStatus.tone}`}
                          >
                            {timeStatus.tone === "active" && (
                              <span className="promo-pulse-dot" aria-hidden />
                            )}
                            {timeStatus.tone === "upcoming" && (
                              <Clock size={11} aria-hidden />
                            )}
                            {timeStatus.tone === "paused" && (
                              <Pause size={11} aria-hidden />
                            )}
                            <span>{timeStatus.label}</span>
                          </div>
                        </div>
                      </td>

                      {/* Column 4: Lượt sử dụng */}
                      <td>
                        <UsageMeter
                          used={num(v.soLuongDaDung)}
                          held={num(v.soLuongDangGiu)}
                          total={v.soLuong != null ? num(v.soLuong) : null}
                        />
                      </td>

                      {/* Column 5: Chi phí sàn */}
                      <td>
                        <div className="promo-subsidy-cell">
                          <span className="promo-subsidy-amount">
                            {formatVnd(num(v.chiPhiSan))}
                          </span>
                          <span className="promo-subsidy-sub">
                            {num(v.soDonDaDung) || 0} đơn áp dụng
                          </span>
                        </div>
                      </td>

                      {/* Column 6: Trạng thái */}
                      <td>
                        <StatusBadge
                          status={str(v.trangThaiHienThi) as DisplayStatus}
                        />
                      </td>

                      {/* Column 7: Thao tác nhanh & Kebab Menu */}
                      <td className="promo-actions-cell">
                        <div className="promo-quick-actions">
                          <button
                            type="button"
                            className="promo-btn-icon"
                            title="Xem chi tiết"
                            aria-label={`Xem chi tiết ${str(v.ma)}`}
                            onClick={() => setDetail(v)}
                          >
                            <Eye size={15} aria-hidden />
                          </button>
                          <button
                            type="button"
                            className="promo-btn-icon"
                            title="Chỉnh sửa"
                            aria-label={`Chỉnh sửa ${str(v.ma)}`}
                            onClick={() => openEdit(v)}
                          >
                            <Pencil size={15} aria-hidden />
                          </button>
                          {str(v.trangThaiHienThi) !== "ENDED" && (
                            <button
                              type="button"
                              className={`promo-btn-icon toggle ${
                                v.trangThai === "ACTIVE" ? "pause" : "play"
                              }`}
                              title={
                                v.trangThai === "ACTIVE"
                                  ? "Tạm dừng chương trình"
                                  : "Tiếp tục chạy"
                              }
                              aria-label={
                                v.trangThai === "ACTIVE"
                                  ? `Tạm dừng ${str(v.ma)}`
                                  : `Tiếp tục ${str(v.ma)}`
                              }
                              onClick={() => toggle(v)}
                            >
                              {v.trangThai === "ACTIVE" ? (
                                <Pause size={15} aria-hidden />
                              ) : (
                                <Play size={15} aria-hidden />
                              )}
                            </button>
                          )}
                          <KebabMenu
                            label={`Thao tác khác cho ${str(v.ma)}`}
                            items={menuFor(v)}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}</PaginatedList>)}
              </tbody>
            </table>
          </div>

          {/* Mobile Card View */}
          <ul className="promo-cards" aria-label="Danh sách khuyến mãi">
            {(<PaginatedList items={visible} list>{(pageItems) => pageItems.map((v) => {
              const timeStatus = getPromoTimeStatus(
                str(v.hieuLucTu),
                str(v.hieuLucDen),
                str(v.trangThaiHienThi),
              );
              return (
                <li key={num(v.maKhuyenMai)} className="promo-card">
                  <div className="promo-card-top">
                    <div>
                      <div className="promo-ticket-chip">
                        <Ticket
                          size={13}
                          className="promo-ticket-icon"
                          aria-hidden
                        />
                        <b className="promo-code-text">{str(v.ma)}</b>
                        <CopyCodeButton code={str(v.ma)} />
                      </div>
                      <div className="promo-name-title">
                        {str(v.tenChuongTrinh) || "—"}
                      </div>
                    </div>
                    <StatusBadge
                      status={str(v.trangThaiHienThi) as DisplayStatus}
                    />
                  </div>
                  <Offer v={v} />
                  <dl className="promo-card-facts">
                    <div>
                      <dt>Thời gian</dt>
                      <dd>
                        {shortDate(str(v.hieuLucTu))} →{" "}
                        {shortDate(str(v.hieuLucDen))} ({timeStatus.label})
                      </dd>
                    </div>
                    <div>
                      <dt>Đã dùng</dt>
                      <dd>
                        {num(v.soLuongDaDung).toLocaleString("vi-VN")} /{" "}
                        {v.soLuong != null
                          ? num(v.soLuong).toLocaleString("vi-VN")
                          : "Không giới hạn"}
                      </dd>
                    </div>
                    <div>
                      <dt>Sàn đã chi</dt>
                      <dd>{formatVnd(num(v.chiPhiSan))}</dd>
                    </div>
                  </dl>
                  <div className="promo-card-actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setDetail(v)}
                    >
                      <Eye size={14} aria-hidden /> Xem chi tiết
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => openEdit(v)}
                    >
                      <Pencil size={14} aria-hidden /> Sửa
                    </button>
                    <KebabMenu
                      label={`Thao tác cho ${str(v.ma)}`}
                      items={menuFor(v)}
                    />
                  </div>
                </li>
              );
            })}</PaginatedList>)}
          </ul>
        </>
      )}
      {detail && (
        <VoucherDetail
          v={detail}
          onClose={() => setDetail(null)}
          onEdit={() => openEdit(detail)}
        />
      )}
    </section>
  );
}
