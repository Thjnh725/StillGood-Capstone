export function ProductGridSkeleton({
  count = 20,
  label = "Đang tải sản phẩm",
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div className="product-grid" role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <div className="product-card skeleton-card" key={i} aria-hidden="true">
          <div className="product-photo skeleton-product-photo">
            <span className="skeleton skeleton-media" />
            <span className="skeleton skeleton-product-expiry" />
          </div>
          <div className="product-body">
            <div className="card-meta-row">
              <span className="skeleton skeleton-product-category" />
              <span className="skeleton skeleton-product-temperature" />
            </div>
            <div className="product-name skeleton-product-title">
              <span className="skeleton" />
              <span className="skeleton" />
            </div>
            <div className="card-stats">
              <span className="skeleton skeleton-product-rating" />
              <span className="skeleton skeleton-product-sales" />
            </div>
            <div className="price-row">
              <div className="price-lockup skeleton-product-price">
                <span className="skeleton" />
                <span className="skeleton" />
              </div>
              <span className="skeleton skeleton-product-button" />
            </div>
            <div className="store-name">
              <span className="skeleton skeleton-product-store" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({
  rows = 4,
  label = "Đang tải",
}: {
  rows?: number;
  label?: string;
}) {
  return (
    <div
      className="skeleton-list"
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      {Array.from({ length: rows }, (_, i) => (
        <span className="skeleton skeleton-row" key={i} aria-hidden="true" />
      ))}
    </div>
  );
}

export function ProductDetailSkeleton() {
  return (
    <div
      className="product-detail-skeleton"
      role="status"
      aria-busy="true"
      aria-label="Đang tải chi tiết sản phẩm"
    >
      <div
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
          marginBottom: 24,
        }}
      >
        <span
          className="skeleton skeleton-pill"
          style={{ width: 70, height: 14 }}
        />
        <span style={{ color: "var(--color-border, #ccc)" }}>/</span>
        <span
          className="skeleton skeleton-pill"
          style={{ width: 110, height: 14 }}
        />
        <span style={{ color: "var(--color-border, #ccc)" }}>/</span>
        <span
          className="skeleton skeleton-pill"
          style={{ width: 160, height: 14 }}
        />
      </div>
      <div className="detail-grid">
        <div className="detail-gallery">
          <div className="skeleton" style={{ height: 460, borderRadius: 20 }} />
          <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
            {[0, 1, 2, 3].map((i) => (
              <span
                className="skeleton"
                key={i}
                style={{ width: 72, height: 72, borderRadius: 10 }}
              />
            ))}
          </div>
        </div>
        <div
          className="detail-pane"
          style={{ display: "flex", flexDirection: "column", gap: 16 }}
        >
          <span
            className="skeleton skeleton-pill"
            style={{ width: 90, height: 22 }}
          />
          <span
            className="skeleton skeleton-title"
            style={{ height: 32, width: "90%" }}
          />
          <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
            <span className="skeleton" style={{ width: 120, height: 18 }} />
            <span className="skeleton" style={{ width: 100, height: 18 }} />
          </div>
          <div
            className="skeleton"
            style={{ height: 86, borderRadius: 14, margin: "8px 0" }}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span className="skeleton" style={{ width: 130, height: 16 }} />
            <div style={{ display: "flex", gap: 10 }}>
              <span
                className="skeleton"
                style={{ width: 140, height: 46, borderRadius: 10 }}
              />
              <span
                className="skeleton"
                style={{ width: 140, height: 46, borderRadius: 10 }}
              />
            </div>
          </div>
          <div style={{ display: "flex", gap: 14, marginTop: 14 }}>
            <span
              className="skeleton skeleton-btn"
              style={{ height: 48, width: 180, borderRadius: 12 }}
            />
            <span
              className="skeleton skeleton-btn"
              style={{ height: 48, width: 180, borderRadius: 12 }}
            />
          </div>
          <div
            style={{
              marginTop: 24,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <span className="skeleton" style={{ width: "100%", height: 14 }} />
            <span className="skeleton" style={{ width: "92%", height: 14 }} />
            <span className="skeleton" style={{ width: "75%", height: 14 }} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function CartSkeleton() {
  return (
    <div
      className="cart-shell"
      role="status"
      aria-busy="true"
      aria-label="Đang tải giỏ hàng"
    >
      <section
        className="panel cart-panel"
        style={{ padding: "0 0 20px 0", overflow: "hidden" }}
      >
        <div className="cart-table-head" style={{ padding: "16px 20px" }}>
          <span />
          <span>Sản phẩm</span>
          <span>Hạn</span>
          <span>Đơn giá</span>
          <span>Số lượng</span>
          <span>Thành tiền</span>
          <span>Thao tác</span>
        </div>
        {[0, 1].map((s) => (
          <div
            className="cart-store-group"
            key={s}
            style={{ marginBottom: 16 }}
          >
            <div
              className="cart-store-heading"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "14px 20px",
              }}
            >
              <span
                className="skeleton"
                style={{ width: 18, height: 18, borderRadius: 4 }}
              />
              <span
                className="skeleton"
                style={{ width: 160, height: 18, borderRadius: 6 }}
              />
              <span
                className="skeleton"
                style={{ width: 220, height: 14, borderRadius: 6 }}
              />
            </div>
            {[0, 1].map((i) => (
              <div
                className="cart-line"
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  padding: "14px 20px",
                }}
              >
                <span
                  className="skeleton"
                  style={{ width: 18, height: 18, borderRadius: 4 }}
                />
                <span
                  className="skeleton skeleton-thumb"
                  style={{ width: 72, height: 72, borderRadius: 10 }}
                />
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <span
                    className="skeleton"
                    style={{ width: "70%", height: 18, borderRadius: 6 }}
                  />
                  <span
                    className="skeleton"
                    style={{ width: "35%", height: 14, borderRadius: 6 }}
                  />
                </div>
                <span
                  className="skeleton skeleton-pill"
                  style={{ width: 80, height: 26, borderRadius: 9999 }}
                />
                <span
                  className="skeleton"
                  style={{ width: 90, height: 20, borderRadius: 6 }}
                />
                <span
                  className="skeleton"
                  style={{ width: 84, height: 32, borderRadius: 8 }}
                />
                <span
                  className="skeleton"
                  style={{ width: 100, height: 20, borderRadius: 6 }}
                />
                <span
                  className="skeleton"
                  style={{ width: 32, height: 32, borderRadius: 8 }}
                />
              </div>
            ))}
          </div>
        ))}
        <div
          className="cart-summary-bar"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "16px 24px",
            marginTop: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span
              className="skeleton"
              style={{ width: 18, height: 18, borderRadius: 4 }}
            />
            <span
              className="skeleton"
              style={{ width: 110, height: 16, borderRadius: 6 }}
            />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <span
              className="skeleton"
              style={{ width: 160, height: 24, borderRadius: 6 }}
            />
            <span
              className="skeleton skeleton-btn"
              style={{ width: 160, height: 44, borderRadius: 10 }}
            />
          </div>
        </div>
      </section>
    </div>
  );
}

export function CheckoutSkeleton() {
  return (
    <div
      className="checkout-shell"
      role="status"
      aria-busy="true"
      aria-label="Đang tải trang thanh toán"
      style={{
        maxWidth: 1080,
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: 24,
        padding: "24px 16px",
      }}
    >
      <div className="panel" style={{ padding: 24, borderRadius: 16 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <span
            className="skeleton skeleton-avatar"
            style={{ width: 28, height: 28 }}
          />
          <span className="skeleton" style={{ width: 180, height: 20 }} />
        </div>
        <span
          className="skeleton"
          style={{ width: "60%", height: 16, marginBottom: 8 }}
        />
        <span className="skeleton" style={{ width: "80%", height: 14 }} />
      </div>
      <div className="panel" style={{ padding: 24, borderRadius: 16 }}>
        <span
          className="skeleton"
          style={{ width: 200, height: 20, marginBottom: 16 }}
        />
        {[0, 1].map((i) => (
          <div
            key={i}
            style={{
              display: "flex",
              gap: 16,
              alignItems: "center",
              padding: "12px 0",
              borderBottom: "1px solid #f0f0f0",
            }}
          >
            <span
              className="skeleton skeleton-thumb"
              style={{ width: 64, height: 64 }}
            />
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <span className="skeleton" style={{ width: "50%", height: 16 }} />
              <span className="skeleton" style={{ width: "30%", height: 14 }} />
            </div>
            <span className="skeleton" style={{ width: 80, height: 18 }} />
          </div>
        ))}
      </div>
      <div
        className="panel"
        style={{
          padding: 24,
          borderRadius: 16,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <span className="skeleton" style={{ width: 180, height: 20 }} />
        <div style={{ display: "flex", gap: 16 }}>
          <span
            className="skeleton"
            style={{ flex: 1, height: 56, borderRadius: 12 }}
          />
          <span
            className="skeleton"
            style={{ flex: 1, height: 56, borderRadius: 12 }}
          />
        </div>
      </div>
    </div>
  );
}

export function OrderDetailSkeleton() {
  return (
    <div
      className="order-detail-skeleton panel"
      role="status"
      aria-busy="true"
      aria-label="Đang tải chi tiết đơn hàng"
      style={{
        padding: 28,
        borderRadius: 16,
        display: "flex",
        flexDirection: "column",
        gap: 24,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingBottom: 16,
          borderBottom: "1px solid #eee",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span
            className="skeleton"
            style={{ width: 220, height: 24, borderRadius: 6 }}
          />
          <span
            className="skeleton"
            style={{ width: 140, height: 14, borderRadius: 4 }}
          />
        </div>
        <span
          className="skeleton skeleton-pill"
          style={{ width: 130, height: 32 }}
        />
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: 16,
        }}
      >
        <div
          style={{
            padding: 16,
            background: "var(--card-subtle, #f9fafb)",
            borderRadius: 12,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <span className="skeleton" style={{ width: 120, height: 16 }} />
          <span className="skeleton" style={{ width: "90%", height: 14 }} />
          <span className="skeleton" style={{ width: "60%", height: 14 }} />
        </div>
        <div
          style={{
            padding: 16,
            background: "var(--card-subtle, #f9fafb)",
            borderRadius: 12,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <span className="skeleton" style={{ width: 120, height: 16 }} />
          <span className="skeleton" style={{ width: "70%", height: 14 }} />
          <span className="skeleton" style={{ width: "50%", height: 14 }} />
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {[0, 1].map((i) => (
          <div
            key={i}
            style={{
              display: "flex",
              gap: 14,
              alignItems: "center",
              padding: "12px 0",
              borderBottom: "1px solid #f5f5f5",
            }}
          >
            <span
              className="skeleton skeleton-thumb"
              style={{ width: 60, height: 60 }}
            />
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <span className="skeleton" style={{ width: "60%", height: 16 }} />
              <span className="skeleton" style={{ width: "25%", height: 12 }} />
            </div>
            <span className="skeleton" style={{ width: 80, height: 16 }} />
          </div>
        ))}
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          gap: 8,
          marginTop: 12,
        }}
      >
        <span className="skeleton" style={{ width: 180, height: 16 }} />
        <span className="skeleton" style={{ width: 180, height: 16 }} />
        <span
          className="skeleton"
          style={{ width: 220, height: 26, borderRadius: 6 }}
        />
      </div>
    </div>
  );
}

export function StorefrontSkeleton() {
  return (
    <div
      className="storefront-skeleton"
      role="status"
      aria-busy="true"
      aria-label="Đang tải cửa hàng"
    >
      <div
        className="skeleton"
        style={{
          height: 220,
          width: "100%",
          borderRadius: 16,
          marginBottom: -40,
        }}
      />
      <div
        style={{
          display: "flex",
          gap: 20,
          alignItems: "flex-end",
          padding: "0 24px",
          position: "relative",
          zIndex: 2,
          marginBottom: 24,
        }}
      >
        <span
          className="skeleton skeleton-avatar"
          style={{
            width: 88,
            height: 88,
            border: "4px solid #fff",
            borderRadius: "50%",
          }}
        />
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            paddingBottom: 8,
          }}
        >
          <span
            className="skeleton"
            style={{ width: 240, height: 26, borderRadius: 6 }}
          />
          <span
            className="skeleton"
            style={{ width: "60%", height: 14, borderRadius: 4 }}
          />
        </div>
      </div>
      <div style={{ display: "flex", gap: 12, marginBottom: 24 }}>
        <span
          className="skeleton skeleton-pill"
          style={{ width: 100, height: 36 }}
        />
        <span
          className="skeleton skeleton-pill"
          style={{ width: 120, height: 36 }}
        />
        <span
          className="skeleton skeleton-pill"
          style={{ width: 110, height: 36 }}
        />
      </div>
      <ProductGridSkeleton count={6} />
    </div>
  );
}

export function LoadingSpinner({
  size = "md",
  label = "Đang tải...",
  className = "",
}: {
  size?: "sm" | "md" | "lg";
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={`loading-state-box ${className}`}
      role="status"
      aria-label={label}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        justifyContent: "center",
      }}
    >
      <span
        className={`loading-spinner ${size === "sm" ? "sm" : size === "lg" ? "lg" : ""}`}
        aria-hidden="true"
      />
      {label && (
        <span
          className="loading-state-label"
          style={{
            fontSize: size === "sm" ? "0.85rem" : "0.95rem",
            color: "var(--muted, #666)",
          }}
        >
          {label}
        </span>
      )}
    </div>
  );
}

export function OrderListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div
      className="order-cards-container"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách đơn hàng"
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      {Array.from({ length: count }, (_, i) => (
        <div className="order-card" key={i} style={{ pointerEvents: "none" }}>
          <div
            className="order-card-head"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span
              className="skeleton skeleton-pill"
              style={{ width: 140, height: 20 }}
            />
            <span
              className="skeleton skeleton-pill"
              style={{ width: 100, height: 24 }}
            />
          </div>
          <div
            className="order-card-body"
            style={{ display: "flex", gap: 14, padding: "16px 0" }}
          >
            <span
              className="skeleton skeleton-thumb"
              style={{ width: 64, height: 64, borderRadius: 10, flexShrink: 0 }}
            />
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <span
                className="skeleton skeleton-line"
                style={{ width: "65%", height: 16 }}
              />
              <span
                className="skeleton skeleton-line short"
                style={{ width: "40%", height: 14 }}
              />
            </div>
          </div>
          <div
            className="order-card-summary"
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 12,
              alignItems: "center",
            }}
          >
            <span className="skeleton" style={{ width: 80, height: 16 }} />
            <span
              className="skeleton skeleton-pill"
              style={{ width: 110, height: 22 }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function StoreGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      className="sd-grid"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách cửa hàng"
    >
      {Array.from({ length: count }, (_, i) => (
        <article className="sd-card" key={i} style={{ pointerEvents: "none" }}>
          <div
            className="skeleton"
            style={{
              height: 160,
              width: "100%",
              borderRadius: "16px 16px 0 0",
            }}
          />
          <div
            className="sd-body"
            style={{
              padding: 16,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <span
              className="skeleton skeleton-title"
              style={{ width: "70%", height: 20 }}
            />
            <span
              className="skeleton skeleton-line"
              style={{ width: "90%", height: 14 }}
            />
            <span
              className="skeleton skeleton-pill"
              style={{ width: "40%", height: 16 }}
            />
          </div>
        </article>
      ))}
    </div>
  );
}
