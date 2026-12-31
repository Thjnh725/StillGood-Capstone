"use client";
import Link from "next/link";
import { ArrowRight, HelpCircle, Package, UserCheck } from "lucide-react";
import { AuthGate } from "../auth/auth-gate";
import { StaffLoginForm } from "./staff-login-form";
import { useMarketplace } from "../shared/marketplace-provider";
import { ComplaintsPanel } from "./complaints-panel";

export function SupportPage() {
  const { session } = useMarketplace();

  return (
    <div className="support-page-container">
      <div className="support-guide-banner">
        <div className="support-guide-left">
          <div className="support-guide-icon">
            <HelpCircle size={24} />
          </div>
          <div className="support-guide-text">
            <h3>Trung tâm Hỗ trợ & Giải quyết Khiếu nại</h3>
            <p>
              Cần yêu cầu đổi trả hoặc báo cáo sự cố về đơn hàng đã nhận? Bạn vui lòng mở chi tiết đơn hàng tương ứng đã hoàn thành để gửi yêu cầu trực tiếp đến cửa hàng.
            </p>
          </div>
        </div>
        <Link href="/don-hang" className="support-guide-btn">
          <Package size={16} />
          <span>Xem đơn hàng của bạn</span>
          <ArrowRight size={14} />
        </Link>
      </div>

      {session ? (
        <div key={session.accessToken} className="support-panels-stack">
          <ComplaintsPanel role={session.role} />
        </div>
      ) : (
        <div className="support-panels-stack">
          <AuthGate />
          <details className="panel sc-panel" style={{ marginTop: 12 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--muted)" }}>
              <UserCheck size={16} style={{ display: "inline", verticalAlign: "middle", marginRight: 6 }} />
              Đăng nhập dành cho nhân viên / quản trị viên
            </summary>
            <div style={{ marginTop: 16 }}>
              <StaffLoginForm />
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
