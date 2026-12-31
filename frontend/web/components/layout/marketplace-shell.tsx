"use client";
import { type ReactNode } from "react";
import { ChatWidget } from "../../features/chat/chat-widget";
import { BuyerAssistant } from "../../features/assistant/buyer-assistant";
import { CancelOrderDialog } from "../../features/orders/cancel-order-dialog";
import { EditDialog } from "../../features/shared/edit-dialog";
import { NoticeToast } from "../../features/shared/notice-toast";
import { ErrorBanner } from "../ui/error-banner";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { RouteScrollReset } from "./route-scroll-reset";

export function MarketplaceShell({ children }: { children: ReactNode }) {
  return (
    <>
      <RouteScrollReset />
      <a className="skip-link" href="#main-content">
        Bỏ qua đến nội dung chính
      </a>
      <SiteHeader />
      <main className="main" id="main-content" tabIndex={-1}>
        <ErrorBanner />
        {children}
      </main>
      <SiteFooter />
      <NoticeToast />
      <EditDialog />
      <CancelOrderDialog />
      <ChatWidget />
      <BuyerAssistant />
    </>
  );
}
