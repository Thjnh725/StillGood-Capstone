import "../login.css";
import { FileCheck2, LockKeyhole, ShieldCheck, UserCheck } from "lucide-react";
import type { Session } from "@stillgood/shared/api";
import { BrandMark } from "../brand-mark";
import { StaffLoginForm } from "./staff-login-form";

const features = [
  { icon: UserCheck, text: "Xét duyệt hồ sơ người bán" },
  { icon: FileCheck2, text: "Kiểm tra giấy phép cửa hàng" },
  { icon: LockKeyhole, text: "Hệ thống bảo mật phiên đăng nhập" },
];

const stats = [
  ["Chờ duyệt", "24"],
  ["Đã duyệt hôm nay", "138"],
  ["Cửa hàng hoạt động", "1.2k"],
];

const rows = [
  { name: "Cửa hàng Bắp Xanh", note: "Giấy phép hợp lệ", ok: true },
  { name: "Tiệm bánh Mây", note: "Cần bổ sung giấy tờ", ok: false },
  { name: "Rau sạch Nhà Vườn", note: "Giấy phép hợp lệ", ok: true },
];

export function LoginScreen({
  onLogin,
}: {
  onLogin: (session: Session) => void;
}) {
  return (
    <main className="login-screen">
      <section className="login-hero">
        <div className="blob blob-a" aria-hidden="true" />
        <div className="blob blob-b" aria-hidden="true" />
        <div className="login-hero-inner">
          <div className="hero-brand">
            <BrandMark />
            <b>StillGood</b>
            <span>Admin</span>
          </div>
          <h1>
            Kiểm soát chất lượng
            <br />
            <em>người bán &amp; cửa hàng</em>
          </h1>
          <p>Khu vực dành riêng cho nhân viên và quản trị viên StillGood</p>

          <div className="mockup" aria-hidden="true">
            <div className="mockup-bar">
              <i />
              <i />
              <i />
              <span>Duyệt hồ sơ</span>
            </div>
            <div className="mockup-body">
              <div className="mockup-stats">
                {stats.map(([label, value]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <b>{value}</b>
                  </div>
                ))}
              </div>
              {rows.map((row) => (
                <div className="mockup-row" key={row.name}>
                  <span className="mockup-avatar">{row.name.charAt(0)}</span>
                  <div>
                    <b>{row.name}</b>
                    <small>{row.note}</small>
                  </div>
                  <span className={row.ok ? "mockup-pill ok" : "mockup-pill wait"}>
                    {row.ok ? "Đã duyệt" : "Chờ xử lý"}
                  </span>
                </div>
              ))}
            </div>
            <div className="mockup-float">
              <ShieldCheck size={18} />
              <div>
                <b>Đã xác minh</b>
                <small>Giấy phép kinh doanh</small>
              </div>
            </div>
          </div>

          <ul className="hero-features">
            {features.map((f) => (
              <li key={f.text}>
                <span aria-hidden="true">
                  <f.icon size={18} />
                </span>
                {f.text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="login-side">
        <div className="login-card">
          <span className="login-badge">
            <ShieldCheck size={15} /> Khu vực quản trị
          </span>
          <h2>Đăng nhập quản trị viên</h2>
          <p className="login-sub">
            Dùng tài khoản nhân viên hoặc quản trị viên để tiếp tục.
          </p>
          <StaffLoginForm onLogin={onLogin} />
          <p className="login-secure">
            <LockKeyhole size={14} /> Kết nối được mã hóa. Phiên đăng nhập tự
            hết hạn để bảo vệ dữ liệu.
          </p>
        </div>
      </section>
    </main>
  );
}
