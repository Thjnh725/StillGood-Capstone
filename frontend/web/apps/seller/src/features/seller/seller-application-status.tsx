"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Info,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Store,
  User,
  XCircle,
} from "lucide-react";

export type ApplicationData = {
  tenCuaHang?: string;
  diaChi?: string;
  hoVaTen?: string;
  cccd?: string;
  sdt?: string;
  email?: string;
  ngayGuiXetDuyet?: string;
};

export function SellerApplicationStatus({
  status,
  reason,
  applicationData,
  onRefresh,
  onResubmit,
  onLogout,
  busy = false,
}: {
  status: string;
  reason?: string;
  applicationData?: ApplicationData;
  onRefresh: () => void;
  onResubmit?: () => void;
  onLogout?: () => void;
  busy?: boolean;
}) {
  const [isAccordionOpen, setIsAccordionOpen] = useState(false);

  const isPending = status === "PENDING";
  const isApproved = status === "APPROVED";
  const isRejected = status === "REJECTED";
  const isRequiresUpdate = status === "REQUIRES_UPDATE";
  const isSuspended = status === "SUSPENDED";

  const maskedCccd = applicationData?.cccd
    ? applicationData.cccd.length === 12
      ? `${applicationData.cccd.slice(0, 3)}******${applicationData.cccd.slice(-3)}`
      : applicationData.cccd
    : "";

  const formattedDate = applicationData?.ngayGuiXetDuyet
    ? new Date(applicationData.ngayGuiXetDuyet).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "";

  const marketplaceUrl =
    typeof window !== "undefined" && window.location.port === "5174"
      ? "http://127.0.0.1:3000/"
      : "/";

  return (
    <div className="application-status-container">
      {/* Top bar with brand and optional subtle logout */}
      <div className="status-top-bar">
        <span className="brand-badge">StillGood · Kênh người bán</span>
        {onLogout && (
          <button
            type="button"
            className="btn-subtle-logout"
            onClick={onLogout}
            disabled={busy}
            title="Đăng xuất khỏi tài khoản"
          >
            <LogOut size={14} />
            <span>Đăng xuất</span>
          </button>
        )}
      </div>

      <div className={`status-card status-${status.toLowerCase()}`}>
        {/* Prominent Single Status Badge */}
        <div className="status-badge-row">
          {isPending && (
            <span className="status-badge badge-pending">
              <Clock size={15} />
              <span>Đang chờ xét duyệt</span>
            </span>
          )}
          {isApproved && (
            <span className="status-badge badge-approved">
              <CheckCircle2 size={15} />
              <span>Đã phê duyệt</span>
            </span>
          )}
          {isRejected && (
            <span className="status-badge badge-rejected">
              <XCircle size={15} />
              <span>Hồ sơ bị từ chối</span>
            </span>
          )}
          {isRequiresUpdate && (
            <span className="status-badge badge-update">
              <AlertTriangle size={15} />
              <span>Cần bổ sung thông tin</span>
            </span>
          )}
          {isSuspended && (
            <span className="status-badge badge-suspended">
              <ShieldAlert size={15} />
              <span>Tài khoản tạm khóa</span>
            </span>
          )}
        </div>

        {/* Title */}
        <h1 className="status-title">
          {isPending && "Hồ sơ đã được gửi thành công"}
          {isApproved && "Hồ sơ người bán đã được duyệt"}
          {isRejected && "Hồ sơ chưa được phê duyệt"}
          {isRequiresUpdate && "Cần bổ sung thông tin hồ sơ"}
          {isSuspended && "Tài khoản người bán bị tạm khóa"}
        </h1>

        {/* Description: concise, max 2 sentences, no 24-48h SLA mention */}
        <p className="status-desc">
          {isPending &&
            "Hồ sơ đăng ký và thông tin cửa hàng của bạn đã được ghi nhận. Ban quản trị sẽ tiến hành thẩm định và kích hoạt Kênh người bán theo quy định."}
          {isApproved &&
            "Hồ sơ người bán của bạn đã được phê duyệt thành công. Bạn có thể truy cập Kênh người bán để bắt đầu thiết lập và quản lý cửa hàng ngay bây giờ."}
          {isRejected &&
            "Hồ sơ đăng ký chưa đáp ứng quy chuẩn của StillGood. Vui lòng xem lý do bên dưới và điều chỉnh hồ sơ để nộp lại."}
          {isRequiresUpdate &&
            "Ban quản trị cần bạn bổ sung thêm một số thông tin cần thiết. Vui lòng kiểm tra yêu cầu chi tiết bên dưới để hoàn thiện hồ sơ."}
          {isSuspended &&
            "Tài khoản người bán hiện đang bị tạm khóa hoạt động. Vui lòng liên hệ bộ phận hỗ trợ đối tác của StillGood để được hỗ trợ mở khóa."}
        </p>

        {/* Reason Box (for Rejected or Requires Update) */}
        {(isRejected || isRequiresUpdate) && reason && (
          <div className="status-reason-box" role="alert">
            <div className="status-reason-header">
              <Info size={15} />
              <b>Lý do từ Ban quản trị:</b>
            </div>
            <p className="status-reason-text">{reason}</p>
          </div>
        )}

        {/* Compact 3-step Timeline (for Pending) */}
        {isPending && (
          <div className="status-timeline-compact" aria-label="Tiến trình xét duyệt">
            <div className="timeline-step step-done">
              <span className="step-circle">
                <CheckCircle2 size={13} />
              </span>
              <span className="step-text">1. Gửi hồ sơ</span>
            </div>
            <div className="timeline-line line-active" />
            <div className="timeline-step step-current">
              <span className="step-circle">
                <Clock size={13} />
              </span>
              <span className="step-text">2. Xét duyệt</span>
            </div>
            <div className="timeline-line" />
            <div className="timeline-step step-pending">
              <span className="step-circle">3</span>
              <span className="step-text">3. Kích hoạt</span>
            </div>
          </div>
        )}

        {/* Collapsible Accordion: Submitted Application Details (Default Closed) */}
        {applicationData && (
          <div className="status-accordion">
            <button
              type="button"
              className="accordion-trigger"
              onClick={() => setIsAccordionOpen((prev) => !prev)}
              aria-expanded={isAccordionOpen}
              aria-controls="application-summary-content"
            >
              <div className="accordion-trigger-label">
                <Store size={15} />
                <span>Xem thông tin hồ sơ đã gửi</span>
              </div>
              <ChevronDown
                size={16}
                className={`accordion-chevron ${isAccordionOpen ? "chevron-open" : ""}`}
              />
            </button>
            {isAccordionOpen && (
              <div id="application-summary-content" className="accordion-content">
                <div className="summary-columns">
                  <div className="summary-col">
                    <h4 className="summary-col-heading">
                      <User size={15} />
                      <span>Định danh người bán</span>
                    </h4>
                    <div className="summary-col-items">
                      {applicationData.hoVaTen && (
                        <div className="summary-item">
                          <span className="summary-label">Người đại diện</span>
                          <span className="summary-value font-medium">{applicationData.hoVaTen}</span>
                        </div>
                      )}
                      {maskedCccd && (
                        <div className="summary-item">
                          <span className="summary-label">Số CCCD</span>
                          <span className="summary-value font-mono">{maskedCccd}</span>
                        </div>
                      )}
                      {applicationData.sdt && (
                        <div className="summary-item">
                          <span className="summary-label">Số điện thoại</span>
                          <span className="summary-value">{applicationData.sdt}</span>
                        </div>
                      )}
                      {applicationData.email && (
                        <div className="summary-item">
                          <span className="summary-label">Email</span>
                          <span className="summary-value">{applicationData.email}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="summary-col">
                    <h4 className="summary-col-heading">
                      <Store size={15} />
                      <span>Thông tin cửa hàng</span>
                    </h4>
                    <div className="summary-col-items">
                      {applicationData.tenCuaHang && (
                        <div className="summary-item">
                          <span className="summary-label">Tên cửa hàng</span>
                          <span className="summary-value font-medium">{applicationData.tenCuaHang}</span>
                        </div>
                      )}
                      {applicationData.diaChi && (
                        <div className="summary-item summary-address">
                          <span className="summary-label">Địa chỉ lấy hàng</span>
                          <span className="summary-value">{applicationData.diaChi}</span>
                        </div>
                      )}
                      {formattedDate && (
                        <div className="summary-item">
                          <span className="summary-label">Thời gian gửi</span>
                          <span className="summary-value">{formattedDate}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Primary Action Area */}
        <div className="status-actions-streamlined">
          {/* Main CTA button according to status */}
          {isPending && (
            <a href={marketplaceUrl} className="primary btn-main-cta">
              <ShoppingBag size={16} />
              <span>Về trang mua sắm</span>
            </a>
          )}

          {isApproved && (
            <button
              type="button"
              className="primary btn-main-cta"
              onClick={onRefresh}
              disabled={busy}
            >
              <Store size={16} />
              <span>Vào Kênh người bán</span>
            </button>
          )}

          {(isRejected || isRequiresUpdate) && onResubmit && (
            <button
              type="button"
              className="primary btn-main-cta"
              onClick={onResubmit}
              disabled={busy}
            >
              <span>{isRequiresUpdate ? "Bổ sung hồ sơ ngay" : "Cập nhật và nộp lại hồ sơ"}</span>
              <ArrowRight size={16} />
            </button>
          )}

          {isSuspended && (
            <a href={marketplaceUrl} className="primary btn-main-cta">
              <ShoppingBag size={16} />
              <span>Về trang mua sắm</span>
            </a>
          )}

          {/* Secondary subtle actions: Refresh status / Back to shop */}
          <div className="status-secondary-actions">
            {isPending && (
              <button
                type="button"
                className="btn-subtle-refresh"
                onClick={onRefresh}
                disabled={busy}
              >
                <RefreshCw size={13} className={busy ? "spin" : undefined} />
                <span>{busy ? "Đang kiểm tra..." : "Kiểm tra trạng thái mới nhất"}</span>
              </button>
            )}

            {(isRejected || isRequiresUpdate || isApproved) && (
              <a href={marketplaceUrl} className="btn-subtle-link">
                <ShoppingBag size={14} />
                <span>Về trang mua sắm</span>
              </a>
            )}

            {(isRejected || isRequiresUpdate) && (
              <button
                type="button"
                className="btn-subtle-refresh"
                onClick={onRefresh}
                disabled={busy}
              >
                <RefreshCw size={13} className={busy ? "spin" : undefined} />
                <span>Làm mới</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
