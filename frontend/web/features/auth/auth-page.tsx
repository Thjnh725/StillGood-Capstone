"use client";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Leaf,
  ShieldCheck,
  Store as StoreIcon,
} from "lucide-react";
import { Field } from "../../components/ui/field";
import { useMarketplace } from "../shared/marketplace-provider";
import { PasswordRecovery } from "./password-recovery";

const perks = [
  { icon: Leaf, text: "Giá tốt mỗi ngày, giảm lãng phí thực phẩm" },
  { icon: StoreIcon, text: "Nhận tại cửa hàng hoặc giao tận nơi" },
  { icon: ShieldCheck, text: "Hạn dùng minh bạch, hoàn tiền nếu sai mô tả" },
];

export function AuthPage() {
  const {
    auth,
    setAuth,
    authReturnTo,
    setAuthReturnTo,
    login,
    error,
    fieldErrors,
    busy,
    setError,
    session,
    router,
  } = useMarketplace();
  const mode = auth ?? "login";
  const backTo = authReturnTo || "/";
  const [recovering, setRecovering] = useState(false);

  function returnToLogin() {
    setRecovering(false);
    setAuth("login");
    setError("");
  }

  // Already signed in, or just finished — leave the page.
  useEffect(() => {
    if (!session) return;
    setAuth(null);
    setAuthReturnTo(null);
    router.replace(backTo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  return (
    <div className="auth-page">
      <div className="auth-hero">
        <div className="auth-hero-brand">
          <img src="/stillgood-logo.png" alt="StillGood" />
          <p>
            Khám phá sản phẩm còn hạn sử dụng với giá tốt. Mua sắm tiết kiệm,
            cùng giảm lãng phí mỗi ngày.
          </p>
          <ul className="auth-hero-perks">
            {perks.map(({ icon: Icon, text }) => (
              <li key={text}>
                <Icon size={18} aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <div className="auth-hero-card">
          <button
            type="button"
            className="auth-page-back"
            onClick={() => (recovering ? returnToLogin() : router.push(backTo))}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Quay lại</span>
          </button>
          {recovering ? (
            <PasswordRecovery onLogin={returnToLogin} />
          ) : (
            <>
              <h1>
                {mode === "login"
                  ? "Chào mừng trở lại"
                  : "Tạo tài khoản StillGood"}
              </h1>
              <p className="modal-intro">
                {mode === "login"
                  ? "Đăng nhập để tiếp tục mua sắm."
                  : "Cùng mua sắm tiết kiệm và sống xanh hơn mỗi ngày."}
              </p>
              <form onSubmit={login}>
                {mode === "register" && (
                  <>
                    <Field
                      label="Họ và tên"
                      name="fullName"
                      minLength={2}
                      maxLength={100}
                      autoComplete="name"
                    />
                    <div className="form-grid">
                      <Field
                        label="Email"
                        name="email"
                        type="email"
                        maxLength={100}
                        autoComplete="email"
                      />
                      <Field
                        label="Số điện thoại"
                        name="phoneNumber"
                        type="tel"
                        pattern="(?:\\+84|0)(?:3|5|7|8|9)[0-9]{8}"
                        title="Nhập số điện thoại Việt Nam gồm 10 số, ví dụ 0912345678"
                        autoComplete="tel"
                      />
                    </div>
                  </>
                )}
                <Field
                  label="Tên đăng nhập"
                  name="username"
                  error={fieldErrors.username}
                  autoComplete="username"
                />
                <Field
                  label="Mật khẩu"
                  name="password"
                  type="password"
                  minLength={mode === "register" ? 8 : 1}
                  maxLength={72}
                  autoComplete={
                    mode === "register" ? "new-password" : "current-password"
                  }
                />
                {mode === "register" && (
                  <Field
                    label="Xác nhận mật khẩu"
                    name="confirmPassword"
                    type="password"
                    minLength={mode === "register" ? 8 : 1}
                    maxLength={72}
                    autoComplete="new-password"
                  />
                )}
                {mode === "login" && (
                  <div className="auth-login-options">
                    <label className="auth-remember-login">
                      <input type="checkbox" name="rememberMe" />
                      <span>Ghi nhớ đăng nhập trong 30 ngày</span>
                    </label>
                    <button
                      type="button"
                      className="text-button auth-forgot-password"
                      onClick={() => {
                        setError("");
                        setRecovering(true);
                      }}
                    >
                      Quên mật khẩu?
                    </button>
                  </div>
                )}
                {error && (
                  <p className="warning" role="alert" style={{ marginBottom: 16 }}>
                    {error}
                  </p>
                )}
                <button className="primary full" disabled={busy}>
                  {busy
                    ? "Đang xử lý…"
                    : mode === "login"
                      ? "Đăng nhập"
                      : "Đăng ký"}
                  <ArrowRight size={17} />
                </button>
              </form>
              <p className="auth-switch">
                {mode === "login" ? "Chưa có tài khoản?" : "Đã có tài khoản?"}{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setAuth(mode === "login" ? "register" : "login");
                    setError("");
                  }}
                >
                  {mode === "login" ? "Đăng ký" : "Đăng nhập"}
                </button>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
