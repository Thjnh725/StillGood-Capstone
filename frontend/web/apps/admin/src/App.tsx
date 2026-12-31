import { useState } from "react";
import { useComplaintCount } from "../../../packages/shared/use-complaint-count";
import { complaintHint } from "./features/complaints/feedback-api";
import {
  Banknote,
  BookOpen,
  LayoutDashboard,
  Layers3,
  LogOut,
  MessageSquareWarning,
  ShieldAlert,
  Tag,
  Truck,
  UserCheck,
  Users,
  Route,
} from "lucide-react";
import {
  restoreSession,
  send,
  setSession,
  type Session,
} from "@stillgood/shared/api";
import { BrandMark } from "./brand-mark";
import { LoginScreen } from "./features/login-screen";
import { SellerApprovals } from "./features/seller-approvals";
import { ComplaintsAdmin } from "./features/complaints/complaints-admin";
import { CarriersAdmin } from "./features/carriers-admin";
import { DispatchAdmin, ShippersAdmin } from "./features/shippers-admin";
import { OverviewAdmin } from "./features/overview-admin";
import { ViolationsAdmin } from "./features/violations-admin";
import { VouchersAdmin } from "./features/vouchers-admin";
import { WithdrawalsAdmin } from "./features/withdrawals-admin";
import { PlatformLedgerAdmin } from "./features/platform-ledger-admin";
import { CategoriesAdmin } from "./features/categories-admin";

type Tab =
  | "overview"
  | "categories"
  | "sellers"
  | "stores"
  | "carriers"
  | "shippers"
  | "dispatch"
  | "violations"
  | "vouchers"
  | "withdrawals"
  | "ledger"
  | "complaints";

export default function App() {
  const [session, setLocalSession] = useState<Session | null>(() =>
    restoreSession(),
  );
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const complaintCount = useComplaintCount(session && ["Admin", "Staff"].includes(session.role) ? session : null, (row) => Boolean(complaintHint(row, session?.role || "Admin")), tab);

  async function logout() {
    setBusy(true);
    try {
      await send("/api/auth/logout", "POST", {});
    } catch {
      // Ignore: the local session is cleared regardless.
    } finally {
      setSession(null);
      setLocalSession(null);
      setBusy(false);
    }
  }

  const authorized = !!session && ["Staff", "Admin"].includes(session.role);
  const overviewTabs = [
    { id: "overview", text: "Tổng quan", icon: LayoutDashboard },
  ] as const;
  const approvalTabs = [
    { id: "sellers", text: "Xét duyệt Kênh người bán", icon: UserCheck },
  ] as const;
  const operationsTabs = [
    { id: "categories", text: "Danh mục sản phẩm", icon: Layers3 },
    { id: "carriers", text: "Đơn vị vận chuyển", icon: Truck },
    { id: "shippers", text: "Người giao hàng", icon: Users },
    { id: "dispatch", text: "Điều phối giao hàng", icon: Route },
    { id: "violations", text: "Vi phạm & chế tài", icon: ShieldAlert },
    { id: "vouchers", text: "Khuyến mãi", icon: Tag },
    { id: "withdrawals", text: "Yêu cầu rút tiền", icon: Banknote },
    { id: "ledger", text: "Dòng tiền nền tảng", icon: BookOpen },
  ] as const;
  const supportTabs = [
    { id: "complaints", text: "Khiếu nại", icon: MessageSquareWarning },
  ] as const;
  const logoutButton = (
    <button className="logout" disabled={busy} onClick={logout}>
      <LogOut size={18} />
      <span>Đăng xuất</span>
    </button>
  );

  if (!session) return <LoginScreen onLogin={setLocalSession} />;

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <BrandMark />
          <div>
            <b>StillGood</b>
            <small>Quản trị</small>
          </div>
        </div>
        {authorized && (
          <nav aria-label="Điều hướng quản trị">
            {overviewTabs.map((t) => (
              <button
                key={t.id}
                className="nav-item"
                aria-current={tab === t.id ? "page" : undefined}
                onClick={() => setTab(t.id)}
              >
                <t.icon size={18} />
                {t.text}
              </button>
            ))}
            <div className="nav-label">Xét duyệt</div>
            {approvalTabs.map((t) => (
              <button
                key={t.id}
                className="nav-item"
                aria-current={tab === t.id ? "page" : undefined}
                onClick={() => setTab(t.id)}
              >
                <t.icon size={18} />
                {t.text}
              </button>
            ))}
            <div className="nav-label">Vận hành</div>
            {operationsTabs.map((t) => (
              <button
                key={t.id}
                className="nav-item"
                aria-current={tab === t.id ? "page" : undefined}
                onClick={() => setTab(t.id)}
              >
                <t.icon size={18} />
                {t.text}
              </button>
            ))}
            <div className="nav-label">Hỗ trợ</div>
            {supportTabs.map((t) => (
              <button
                key={t.id}
                className="nav-item"
                aria-current={tab === t.id ? "page" : undefined}
                onClick={() => setTab(t.id)}
              >
                <t.icon size={18} />
                {t.text}
                {complaintCount > 0 && <span className="admin-nav-count" aria-label={`${complaintCount} khiếu nại cần xử lý`}>{complaintCount > 99 ? "99+" : complaintCount}</span>}
              </button>
            ))}
          </nav>
        )}
        <div className="grow" />
        {session && (
          <>
            <div className="admin-user">
              <span className="avatar" aria-hidden="true">
                {session.fullName.trim().charAt(0).toUpperCase() || "A"}
              </span>
              <div>
                <b>{session.fullName}</b>
                <small>
                  {session.role === "Admin" ? "Quản trị viên" : "Nhân viên"}
                </small>
              </div>
            </div>
            {logoutButton}
          </>
        )}
      </aside>
      <main
        className={
          tab === "complaints" ? "admin-main complaints-wide" : "admin-main"
        }
      >
        {authorized ? (
          <>
            {tab === "overview" ? (
              <OverviewAdmin onNavigate={(next) => setTab(next === "stores" ? "sellers" : next)} />
            ) : tab === "sellers" || tab === "stores" ? (
              <SellerApprovals />
            ) : tab === "categories" ? (
              <CategoriesAdmin canManage={session.role === "Admin"} />
            ) : tab === "carriers" ? (
              <CarriersAdmin />
            ) : tab === "shippers" ? (
              <ShippersAdmin />
            ) : tab === "dispatch" ? (
              <DispatchAdmin />
            ) : tab === "violations" ? (
              <ViolationsAdmin />
            ) : tab === "vouchers" ? (
              <VouchersAdmin />
            ) : tab === "withdrawals" ? (
              <WithdrawalsAdmin />
            ) : tab === "ledger" ? (
              <PlatformLedgerAdmin />
            ) : (
              <ComplaintsAdmin role={session.role} />
            )}
          </>
        ) : (
          <section className="panel login-panel">
            <h2>Tài khoản hiện tại không có quyền quản trị</h2>
            <p className="small">
              Đăng xuất khỏi tài khoản {session.fullName} để đăng nhập bằng tài
              khoản nhân viên/quản trị viên.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
