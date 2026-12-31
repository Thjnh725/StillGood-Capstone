"use client";
import { useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { Field } from "../../components/ui/field";
import { send } from "../../lib/api";

export function PasswordRecovery({ onLogin }: { onLogin: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setError("");
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirmPassword") ?? "")) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      setError("Mật khẩu không được vượt quá 72 byte.");
      return;
    }
    setBusy(true);
    try {
      await send("/api/auth/reset-password", "POST", {
        email: String(form.get("email") ?? "").trim(),
        phoneNumber: String(form.get("phoneNumber") ?? "").trim(),
        password,
      });
      setDone(true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể xử lý yêu cầu. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>{done ? "Đã đổi mật khẩu" : "Quên mật khẩu?"}</h1>
      <p className="modal-intro" role={done ? "status" : undefined}>
        {done
          ? "Mật khẩu đã được cập nhật. Bạn có thể đăng nhập bằng mật khẩu mới."
          : "Nhập email và số điện thoại đã đăng ký để đặt lại mật khẩu."}
      </p>
      {done ? (
        <button type="button" className="primary full" onClick={onLogin}>
          Về đăng nhập <ArrowRight size={17} />
        </button>
      ) : (
        <form onSubmit={submit}>
          <Field
            label="Email đã đăng ký"
            name="email"
            type="email"
            maxLength={100}
            autoComplete="email"
            disabled={busy}
          />
          <Field
            label="Số điện thoại đã đăng ký"
            name="phoneNumber"
            type="tel"
            maxLength={15}
            pattern={"(?:\\+84|0)(?:3|5|7|8|9)[0-9]{8}"}
            title="Nhập số điện thoại Việt Nam, ví dụ 0912345678"
            autoComplete="tel"
            disabled={busy}
          />
          <Field
            label="Mật khẩu mới"
            name="password"
            type="password"
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            disabled={busy}
          />
          <Field
            label="Xác nhận mật khẩu mới"
            name="confirmPassword"
            type="password"
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            disabled={busy}
          />
          {error && (
            <p className="warning" role="alert">
              {error}
            </p>
          )}
          <button className="primary full" disabled={busy}>
            {busy ? "Đang xử lý…" : "Đặt lại mật khẩu"}
            <ArrowRight size={17} />
          </button>
        </form>
      )}
    </>
  );
}
