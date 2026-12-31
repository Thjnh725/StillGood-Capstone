import { normalizeUsername } from "../../../../packages/shared/credentials";
import { ValidatedForm } from "../components/validated-form";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import {
  raw,
  send,
  setSession,
  str,
  type Session,
} from "@stillgood/shared/api";

export function StaffLoginForm({
  onLogin,
}: {
  onLogin: (session: Session) => void;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [visible, setVisible] = useState(false);
  async function staffLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const username = normalizeUsername(String(form.get("username") || ""));
    const password = String(form.get("password") || "");

    if (!username) {
      setError("Vui lòng nhập tên đăng nhập.");
      return;
    }
    if (!password) {
      setError("Vui lòng nhập mật khẩu.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const result = raw(
        await send("/api/auth/login?role=staff", "POST", {
          username,
          password,
        }),
      );
      if (
        !["Staff", "Admin"].includes(str(result.role)) ||
        !str(result.accessToken)
      )
        throw new Error("Tài khoản không có quyền nhân viên.");
      const next: Session = {
        accessToken: str(result.accessToken),
        fullName: str(result.fullName),
        role: str(result.role),
        expiresAt: str(result.expiresAt),
      };
      setSession(next);
      onLogin(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đăng nhập được.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <ValidatedForm onSubmit={staffLogin}>
      <label className="field">
        Tên đăng nhập
        <input name="username" autoComplete="username" required />
      </label>
      <label className="field">
        Mật khẩu
        <span className="password-input">
          <input
            name="password"
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            required
          />
          <button
            type="button"
            className="password-toggle"
            aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            aria-pressed={visible}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setVisible((v) => !v)}
          >
            {visible ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        </span>
      </label>
      <div className="login-row">
        <button
          type="button"
          className="forgot"
          onClick={() =>
            setError(
              "Vui lòng liên hệ quản trị hệ thống để được cấp lại mật khẩu.",
            )
          }
        >
          Quên mật khẩu?
        </button>
      </div>
      <button className="primary" disabled={busy}>
        {busy ? "Đang đăng nhập…" : "Đăng nhập quản lý"}
      </button>
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
    </ValidatedForm>
  );
}
