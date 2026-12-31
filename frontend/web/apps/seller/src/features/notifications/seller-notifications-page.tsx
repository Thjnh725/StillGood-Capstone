import { SellerPageHeader } from "../../components/ui/seller-page-header";
import { Pagination } from "../../components/ui/pagination";
import { ArrowLeft, Bell, CheckCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { list, num, raw, request } from "../../lib/api";
import { CATEGORY_LABELS, notificationTime, notificationPresentation, parseNotification, type AppNotification, type NotificationCategory } from "./notification-utils";
import { CategoryIcon, NotificationRow } from "./notification-row";
import { useSellerNotifications } from "./seller-notifications-context";

const PAGE_SIZE = 20;
export function SellerNotificationsPage() {
  const { groups, items, unread, loading, error, pending, revision, refresh, markAllRead, openItem } = useSellerNotifications();
  const [category, setCategory] = useState<NotificationCategory | null>(null);
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState<AppNotification[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [total, setTotal] = useState(0);
  const [groupUnread, setGroupUnread] = useState(0);
  const [retry, setRetry] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const lastCategory = useRef<NotificationCategory | null>(null);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (category) heading.current?.focus();
    else if (lastCategory.current) root.current?.querySelector<HTMLButtonElement>(`[data-category="${lastCategory.current}"]`)?.focus();
    else heading.current?.focus();
  }, [category]);
  useEffect(() => {
    if (!category) return;
    let alive = true;
    setHistoryLoading(true); setHistoryError("");
    request(`/api/notifications/categories/${category}?page=${page}&pageSize=${PAGE_SIZE}`)
      .then(result => {
        if (!alive) return;
        const data = raw(result); const nextTotal = num(data.total);
        const pages = Math.max(1, Math.ceil(nextTotal / PAGE_SIZE));
        if (page > pages) { setPage(pages); return; }
        setHistory(list(data.items).map(parseNotification)); setTotal(nextTotal); setGroupUnread(num(data.unread));
      })
      .catch(e => { if (alive) setHistoryError(e instanceof Error ? e.message : "Không tải được lịch sử thông báo."); })
      .finally(() => { if (alive) setHistoryLoading(false); });
    return () => { alive = false; };
  }, [category, page, revision, retry]);
  const sorted = [...groups].sort((a, b) => Object.keys(CATEGORY_LABELS).indexOf(a.category) - Object.keys(CATEGORY_LABELS).indexOf(b.category));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return <section ref={root} className="sn-page">
    <SellerPageHeader title={category ? CATEGORY_LABELS[category] : "Thông báo"} description={category ? "Lịch sử thông báo của nhóm" : "Theo dõi những cập nhật quan trọng của cửa hàng."} titleRef={heading} leading={category && <button type="button" className="sn-back" aria-label="Quay lại danh mục thông báo" onClick={() => setCategory(null)}><ArrowLeft size={20} /></button>}>
      <button type="button" className="sn-mark-all" disabled={pending || (category ? groupUnread === 0 || historyLoading : unread === 0 || loading)} onClick={() => void markAllRead(category ?? undefined)}><CheckCheck size={17} aria-hidden />{pending ? "Đang cập nhật…" : "Đánh dấu tất cả đã đọc"}</button>
    </SellerPageHeader>
    <div className="sn-overview-strip"><span><Bell size={16} aria-hidden />{category ? CATEGORY_LABELS[category] : "Hộp thông báo"}</span><strong>{category ? groupUnread : unread} chưa đọc</strong><small>Bấm vào thông báo để mở nội dung liên quan.</small></div>
    {error && <div className="sn-error" role="alert">{error}<button type="button" onClick={() => void refresh()}>Thử lại</button></div>}
    {category ? <div className="sn-container" aria-busy={historyLoading}>
      {historyLoading ? <p className="sn-empty" role="status">Đang tải lịch sử thông báo…</p> : historyError ? <div className="sn-error" role="alert">{historyError}<button type="button" onClick={() => setRetry(v => v + 1)}>Thử lại</button></div> : !history.length ? <p className="sn-empty">Nhóm này chưa có thông báo.</p> : <>
        <ul className="sn-history">{history.map(item => <li key={item.id}><NotificationRow item={item} disabled={pending} onOpen={value => void openItem(value)} /></li>)}</ul>
        <Pagination currentPage={page} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} unit="thông báo" />
      </>}
    </div> : loading ? <p className="sn-empty" role="status">Đang tải thông báo…</p> : !groups.length && !error ? <div className="sn-container sn-empty"><Bell size={30} strokeWidth={1.5} aria-hidden /><h3>Chưa có thông báo</h3><p>Các cập nhật của cửa hàng sẽ được phân nhóm tại đây.</p></div> : <>
      <ul className="sn-container sn-categories" aria-label="Danh mục thông báo">{sorted.map(group => <li key={group.category}><button type="button" data-category={group.category} className={`sn-category-row${group.unread ? " has-unread" : ""}`} onClick={() => { lastCategory.current = group.category; setPage(1); setGroupUnread(group.unread); setCategory(group.category); }}>
        <CategoryIcon category={group.category} /><span className="sn-category-copy"><span className="sn-category-title">{CATEGORY_LABELS[group.category]}</span><span className="sn-category-preview">{group.total} thông báo · {notificationPresentation(group.latest).title}</span></span>
        <span className="sn-category-time">{notificationTime(group.latest.thoiGian)}</span><span className="sn-category-badge-slot">{group.unread > 0 && <span className="sn-count" aria-label={`${group.unread} chưa đọc`}>{group.unread > 99 ? "99+" : group.unread} chưa đọc</span>}</span><ChevronRight className="sn-category-chevron" size={18} aria-hidden />
      </button></li>)}</ul>
      {items.length > 0 && <section className="sn-recent"><h3>Thông báo gần đây</h3><ul className="sn-container sn-history">{items.slice(0, 5).map(item => <li key={item.id}><NotificationRow item={item} disabled={pending} onOpen={value => void openItem(value)} /></li>)}</ul></section>}
    </>}
  </section>;
}
