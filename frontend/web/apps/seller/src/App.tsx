import { ErrorBoundary } from "./components/ui/error-boundary";
import "../../../components/ui/error-banner.css";
import { AuthDialog } from "./features/auth/auth-dialog";
import { CancelOrderDialog } from "./features/orders/cancel-order-dialog";
import { EditDialog } from "./features/shared/edit-dialog";
import { MarketplaceProvider } from "./features/shared/marketplace-provider";
import { NoticeToast } from "./features/shared/notice-toast";
import { ErrorBanner } from "./components/ui/error-banner";
import { SellerPage } from "./features/seller/seller-page";

function Shell() {
  return (
    <>
      <main className="app-main">
        <ErrorBanner />
        <SellerPage />
      </main>
      <NoticeToast />
      <AuthDialog />
      <EditDialog />
      <CancelOrderDialog />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MarketplaceProvider>
        <Shell />
      </MarketplaceProvider>
    </ErrorBoundary>
  );
}
