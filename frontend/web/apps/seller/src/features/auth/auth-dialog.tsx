"use client";
import { ArrowRight } from "lucide-react";
import { BrandMark } from "../../components/ui/brand-mark";
import { Field } from "../../components/ui/field";
import { Modal } from "../../components/ui/modal";
import { useMarketplace } from "../shared/marketplace-provider";

export function AuthDialog() {
  const { auth, setAuth, login, error, fieldErrors, busy, setError } = useMarketplace();
  return (
    auth && (
      <Modal
        title={
          auth === "login" ? "Chào mừng trở lại" : "Tạo tài khoản StillGood"
        }
        onClose={() => setAuth(null)}
      >
        <div className="auth-brand">
          <BrandMark />
          <p className="modal-intro">
            Cùng mua sắm tiết kiệm và sống xanh hơn mỗi ngày.
          </p>
        </div>
        <form onSubmit={login}>
          {auth === "register" && (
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
            minLength={auth === "register" ? 8 : 1}
            maxLength={72}
            autoComplete={
              auth === "register" ? "new-password" : "current-password"
            }
          />
          {auth === "register" && (
            <Field
              label="Xác nhận mật khẩu"
              name="confirmPassword"
              type="password"
              minLength={auth === "register" ? 8 : 1}
              maxLength={72}
              autoComplete="new-password"
            />
          )}
          {auth === "login" && <label className="auth-remember"><input type="checkbox" name="rememberMe" /> Ghi nhớ đăng nhập trong 30 ngày</label>}
          {error && (
            <p className="warning" role="alert" style={{ marginBottom: 16 }}>
              {error}
            </p>
          )}
          <button className="primary full" disabled={busy}>
            {busy ? "Đang xử lý…" : auth === "login" ? "Đăng nhập" : "Đăng ký"}
            <ArrowRight size={17} />
          </button>
        </form>
        <p className="auth-switch">
          {auth === "login" ? "Chưa có tài khoản?" : "Đã có tài khoản?"}{" "}
          <button
            className="text-button"
            onClick={() => {
              setAuth(auth === "login" ? "register" : "login");
              setError("");
            }}
          >
            {auth === "login" ? "Đăng ký" : "Đăng nhập"}
          </button>
        </p>
      </Modal>
    )
  );
}
