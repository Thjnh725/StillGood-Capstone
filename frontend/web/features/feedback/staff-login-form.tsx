"use client";
import { useState, type FormEvent } from "react";
import { raw, send, setSession, str } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";

export function StaffLoginForm() {
  const { updateSession } = useMarketplace();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function staffLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = raw(
        await send("/api/auth/login?role=staff", "POST", {
          username: form.get("username"),
          password: form.get("password"),
        }),
      );
      if (
        !["Staff", "Admin"].includes(str(result.role)) ||
        !str(result.accessToken)
      )
        throw new Error("Tài khoản không có quyền nhân viên.");
      const next = {
        accessToken: str(result.accessToken),
        fullName: str(result.fullName),
        role: str(result.role),
        expiresAt: str(result.expiresAt),
      };
      setSession(next);
      updateSession(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đăng nhập được.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={staffLogin}>
      <label className="field">
        Tên đăng nhập
        <input name="username" autoComplete="username" required />
      </label>
      <label className="field">
        Mật khẩu
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      <button className="primary" disabled={busy}>
        Đăng nhập quản lý
      </button>
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
    </form>
  );
}
