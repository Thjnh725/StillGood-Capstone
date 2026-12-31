"use client";
import { usePathname } from "next/navigation";
import { CatalogPage } from "../features/catalog/catalog-page";
import { ProductPage } from "../features/catalog/product-page";
import { StoresPage } from "../features/stores/stores-page";
import { StorefrontPage } from "../features/stores/storefront-page";
import { CartPage } from "../features/cart/cart-page";
import { CheckoutPage } from "../features/checkout/checkout-page";
import { OrdersPage } from "../features/orders/orders-page";
import { OrderDetailPage } from "../features/orders/order-detail-page";
import { AccountPage } from "../features/account/account-page";
import NotFound from "../app/not-found";
import { SupportPage } from "../features/feedback/support-page";
import { AuthPage } from "../features/auth/auth-page";
import { ChatPage } from "../features/chat/chat-page";
import { WalletPage } from "../features/wallet/wallet-page";

/** Static build adapter. Feature views are shared with the App Router pages. */
export function StaticMarketplaceRouter() {
  const path = usePathname();
  if (/^\/cua-hang\/[^/]+\/?$/.test(path)) return <StorefrontPage />;
  if (/^\/don-hang\/[^/]+\/?$/.test(path)) return <OrderDetailPage />;
  switch (path) {
    case "/":
    case "/tim-kiem":
      return <CatalogPage />;
    case "/cua-hang":
      return <StoresPage />;
    case "/gio-hang":
      return <CartPage />;
    case "/thanh-toan":
      return <CheckoutPage />;
    case "/don-hang":
      return <OrdersPage />;
    case "/tai-khoan":
      return <AccountPage />;
    case "/ho-tro":
      return <SupportPage />;
    case "/dang-nhap":
      return <AuthPage />;
    case "/tin-nhan":
      return <ChatPage />;
    case "/vi-stillgood":
      return <WalletPage />;
    default:
      return /^\/san-pham\/[^/]+\/?$/.test(path) ? (
        <ProductPage />
      ) : (
        <NotFound />
      );
  }
}
