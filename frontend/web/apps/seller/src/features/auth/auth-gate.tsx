"use client";
import {
  ArrowRight,
  ChartNoAxesCombined,
  PackageCheck,
  ShieldCheck,
} from "lucide-react";
import { BrandMark } from "../../components/ui/brand-mark";
import { Field } from "../../components/ui/field";
import { useMarketplace } from "../shared/marketplace-provider";

const perks = [
  {
    icon: PackageCheck,
    title: "Đăng bán theo lô",
    text: "Nhập số lượng và hạn dùng, giá tự giảm khi hàng gần hết hạn.",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Theo dõi doanh thu",
    text: "Xem đơn hàng và doanh thu theo ngày ngay trên một màn hình.",
  },
  {
    icon: ShieldCheck,
    title: "Giảm lãng phí",
    text: "Bán đúng lúc để không còn thực phẩm bị bỏ phí.",
  },
];

export function AuthGate() {
  const { setAuth, login, error, busy } = useMarketplace();
  return (
    <section className="auth-gate" aria-labelledby="auth-gate-title">
      <div className="auth-gate-hero">
        <BrandMark />
        <span className="eyebrow">Kênh người bán StillGood</span>
        <h1 id="auth-gate-title">Bán thực phẩm cận date, đúng lúc và đúng giá</h1>
        <p>
          Đăng nhập để quản lý cửa hàng, lô hàng và đơn hàng của bạn.
        </p>
        <ul className="auth-gate-perks">
          {perks.map((p) => (
            <li key={p.title}>
              <span className="perk-icon" aria-hidden="true">
                <p.icon size={20} />
              </span>
              <div>
                <b>{p.title}</b>
                <span>{p.text}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="auth-gate-card">
        <h2>Đăng nhập kênh người bán</h2>
        <p>Nhập tài khoản để quản lý cửa hàng, lô hàng và đơn hàng.</p>
        <form onSubmit={login} className="auth-gate-form">
          <Field
            label="Tên đăng nhập"
            name="username"
            minLength={1}

            autoComplete="username"
          />
          <Field
            label="Mật khẩu"
            name="password"
            type="password"
            minLength={1}
            maxLength={72}
            autoComplete="current-password"
          />
          <label className="auth-remember"><input type="checkbox" name="rememberMe" /> Ghi nhớ đăng nhập trong 30 ngày</label>
          {error && (
            <p className="warning" role="alert">
              {error}
            </p>
          )}
          <button className="primary full" disabled={busy}>
            {busy ? "Đang xử lý…" : "Đăng nhập"} <ArrowRight size={17} />
          </button>
        </form>
        <div className="auth-gate-divider">
          <span>Chưa có tài khoản?</span>
        </div>
        <button
          type="button"
          className="secondary full"
          onClick={() => setAuth("register")}
        >
          Tạo tài khoản mới
        </button>
        <small>
          Hồ sơ người bán sẽ được quản trị viên xét duyệt trước khi cửa hàng
          hoạt động.
        </small>
      </div>
    </section>
  );
}
