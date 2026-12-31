"use client";
import { usePathname, useRouter } from "next/navigation";
import { useAccountState } from "../account/use-account-state";
import { useAuthState } from "../auth/use-auth-state";
import { useCartState } from "../cart/use-cart-state";
import { useChatState } from "../chat/use-chat-state";
import { useCatalogState } from "../catalog/use-catalog-state";
import { useOrdersState } from "../orders/use-orders-state";
import { useSellerState } from "../seller/use-seller-state";
import { useSharedState } from "./use-shared-state";
import { useStoreLocationState } from "../stores/use-store-location-state";
export function useMarketplaceState() {
  const router = useRouter();
  const path = usePathname() || "/";
  const auth = useAuthState();
  const catalog = useCatalogState(path);
  const cart = useCartState();
  const chat = useChatState();
  const orders = useOrdersState();
  const seller = useSellerState();
  const account = useAccountState();
  const shared = useSharedState();
  const storeLocation = useStoreLocationState();
  // Login/register is a dedicated page (not a popup), so asking for it navigates
  // there and remembers where to send the buyer back once it's done.
  function setAuth(mode: "login" | "register" | null) {
    if (mode && path !== "/dang-nhap") {
      auth.setAuthReturnTo(path);
      router.push("/dang-nhap");
    }
    auth.setAuth(mode);
  }
  // Chat is a floating widget (Shopee-style), not a page navigation — asking
  // to chat with a store just opens it over whatever page the buyer is on.
  // An optional draft (e.g. "Tôi cần hỗ trợ về đơn #67") carries the context
  // the buyer opened chat from into the message composer.
  function setChatStoreId(storeId: number | null, draft?: string) {
    if (storeId) chat.setChatOpen(true);
    chat.setChatDraft(draft ?? "");
    chat.setChatStoreId(storeId);
  }
  return {
    router,
    path,
    ...auth,
    ...catalog,
    ...cart,
    ...chat,
    ...orders,
    ...seller,
    ...account,
    ...shared,
    ...storeLocation,
    setAuth,
    setChatStoreId,
  };
}
