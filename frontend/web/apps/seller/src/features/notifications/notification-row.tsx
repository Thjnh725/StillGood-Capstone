import { Banknote, Clock3, MessageSquareWarning, Package, Settings, Star, Tag, Truck } from "lucide-react";
import { categoryOf, notificationDate, notificationTime, notificationPresentation, type AppNotification, type NotificationCategory } from "./notification-utils";
export const CATEGORY_ICONS = { orders: Package, shipping: Truck, reviews: Star, finance: Banknote, complaints: MessageSquareWarning, promotions: Tag, system: Settings, expiry: Clock3 };
export function CategoryIcon({ category }: { category: NotificationCategory }) {
  const Icon = CATEGORY_ICONS[category];
  return <span className={`sn-category-icon ${category}`}><Icon size={20} strokeWidth={1.7} aria-hidden /></span>;
}
export function NotificationRow({ item, onOpen, disabled = false }: { item: AppNotification; onOpen: (item: AppNotification) => void; disabled?: boolean }) {
  const date = notificationDate(item.thoiGian);
  const presentation = notificationPresentation(item);
  return <button type="button" className={`sn-notification sn-tone-${presentation.tone}${item.daDoc ? "" : " unread"}`} onClick={() => onOpen(item)} disabled={disabled}>
    <CategoryIcon category={categoryOf(item.loai)} />
    <span className="sn-notification-copy">
      <span className="sn-notification-heading"><span className="sn-notification-title">{presentation.title}</span>{presentation.badge && <span className={`sn-severity ${presentation.tone}`}>{presentation.badge}</span>}</span>
      <span className="sn-notification-body">{presentation.body}</span>
      <span className="sn-notification-meta"><time dateTime={Number.isFinite(date.getTime()) ? date.toISOString() : undefined}>{notificationTime(item.thoiGian)}</time><span className={item.daDoc ? "sn-read-label" : "sn-new-label"}>{item.daDoc ? "Đã đọc" : "Chưa đọc"}</span></span>
    </span>
    <span className="sn-notification-action">{presentation.action}<span aria-hidden> →</span></span>
  </button>;
}
