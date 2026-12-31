import { LoaderCircle, Store, TriangleAlert } from "lucide-react";

export function ApplicationLoadState({ error, onRetry, variant = "profile" }: { error?: string; onRetry?: () => void; variant?: "profile" | "access" }) {
  const access = variant === "access";
  return (
    <div className="application-load-layout">
      <section className="application-load-card" role={error ? "alert" : "status"} aria-live="polite" aria-busy={!error}>
        <div className={`application-load-icon${error ? " is-error" : ""}`} aria-hidden="true">
          {error ? <TriangleAlert size={28} /> : <Store size={28} />}
        </div>
        <span className="application-load-brand">StillGood · Kênh người bán</span>
        <h2>{error ? access ? "Chưa kết nối được kênh người bán" : "Chưa tải được hồ sơ" : access ? "Đang kết nối kênh người bán" : "Đang chuẩn bị hồ sơ của bạn"}</h2>
        <p>{error || (access ? "Vui lòng đợi một chút. StillGood đang kiểm tra tài khoản và thông tin đăng ký cửa hàng của bạn." : "Vui lòng đợi một chút. Thông tin đã lưu sẽ được điền vào hồ sơ đăng ký cửa hàng.")}</p>
        {error ? (
          <button type="button" className="primary application-load-retry" onClick={onRetry}>{access ? "Kết nối lại" : "Tải lại hồ sơ"}</button>
        ) : (
          <>
            {!access && <div className="application-load-preview" aria-hidden="true"><span /><span /><span /></div>}
            <div className="application-load-caption"><LoaderCircle size={16} aria-hidden="true" /> {access ? "Đang kiểm tra tài khoản…" : "Đang tải thông tin đã lưu…"}</div>
          </>
        )}
      </section>
    </div>
  );
}
