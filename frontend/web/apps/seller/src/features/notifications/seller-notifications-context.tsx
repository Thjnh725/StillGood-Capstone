import { createContext, useContext, type ReactNode } from "react";
import { num } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { useNotifications } from "./use-notifications";
import { categoryOf, notificationPresentation, type AppNotification } from "./notification-utils";
import { playChime } from "./notification-chime";
import { focusComplaint } from "../feedback/complaint-focus";

type NotificationsState = ReturnType<typeof useNotifications> & {
  openAll: () => void; openItem: (item: AppNotification) => Promise<boolean>;
};
const Context = createContext<NotificationsState | null>(null);
export function SellerNotificationsProvider({ children }: { children: ReactNode }) {
  const { session, setNotice, setSellerTab, setOrderDetail, setModal, viewOrder, setLotFocusId, setLotExpiryFilter, setLotProductFilter } = useMarketplace();
  const notifications = useNotifications({
    enabled: session?.role === "Seller", sessionKey: session?.accessToken ?? "",
    onIncoming: item => { if (item.amThanh) playChime(); const display = notificationPresentation(item); setNotice(`${display.title}. ${display.body}`); },
  });
  function openAll() { setModal(null); setOrderDetail(null); setSellerTab("notifications"); }
  async function openItem(item: AppNotification) {
    if (!await notifications.markRead(item)) return false;
    setModal(null); setOrderDetail(null);
    const category = categoryOf(item.loai);
    const orderId = num(item.duLieu.maDonHang);
    const complaintId = num(item.duLieu.maKhieuNai);
    if (complaintId > 0) {
      setSellerTab("complaints"); focusComplaint(complaintId); return true;
    }
    // Existing order/shipping/expiry events all carry an authorized order ID.
    if (orderId > 0 && ["orders", "shipping", "expiry"].includes(category)) {
      setSellerTab("orders"); await viewOrder(orderId); return true;
    }
    if (category === "expiry") {
      const lotId = num(item.duLieu.maLo);
      setLotProductFilter(null);
      setLotFocusId(lotId);
      setLotExpiryFilter(lotId ? "all" : "near");
      setSellerTab("lots");
      if (!lotId) setNotice("Thông báo cũ không có mã lô. Đang mở danh sách lô cận hạn.");
      return true;
    }
    const tabs = { orders: "orders", shipping: "orders", reviews: "reviews", finance: "finance", complaints: "complaints", promotions: "vouchers", expiry: "lots", system: "stores" };
    setSellerTab(tabs[category]);
    return true;
  }
  return <Context.Provider value={{ ...notifications, openAll, openItem }}>{children}</Context.Provider>;
}
export function useSellerNotifications() {
  const context = useContext(Context);
  if (!context) throw new Error("SellerNotificationsProvider is required");
  return context;
}
