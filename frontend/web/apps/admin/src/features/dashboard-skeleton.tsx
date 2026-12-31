export function DashboardSkeleton({
  financeOnly = false,
}: {
  financeOnly?: boolean;
}) {
  if (financeOnly) {
    return (
      <div
        className="template-panel admin-finance-skeleton"
        role="status"
        aria-label="Đang tải tài chính cửa hàng"
      >
        <div aria-hidden="true">
          <span className="admin-skeleton skeleton-heading" />
          <div className="admin-skeleton-filter-row">
            <span className="admin-skeleton" />
            <span className="admin-skeleton" />
            <span className="admin-skeleton" />
          </div>
          {Array.from({ length: 5 }, (_, i) => (
            <div className="admin-skeleton-table-row" key={i}>
              {Array.from({ length: 4 }, (_, j) => (
                <span className="admin-skeleton" key={j} />
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div
      className="admin-dashboard-skeleton"
      role="status"
      aria-label="Đang tải tổng quan hệ thống"
    >
      <div aria-hidden="true">
        <div className="template-metrics">
          {Array.from({ length: 4 }, (_, i) => (
            <article key={i}>
              <div className="admin-skeleton-metric">
                <span className="admin-skeleton skeleton-label" />
                <span className="admin-skeleton skeleton-value" />
                <span className="admin-skeleton skeleton-caption" />
              </div>
            </article>
          ))}
        </div>
        <div className="template-analysis-grid">
          <div className="template-panel">
            <span className="admin-skeleton skeleton-heading" />
            <span className="admin-skeleton skeleton-caption" />
            <div className="admin-skeleton skeleton-chart" />
          </div>
          <div className="template-panel">
            <span className="admin-skeleton skeleton-heading" />
            {Array.from({ length: 4 }, (_, i) => (
              <span className="admin-skeleton skeleton-finance-item" key={i} />
            ))}
          </div>
        </div>
        <div className="template-bottom-grid">
          {[0, 1].map((i) => (
            <div className="template-panel" key={i}>
              <span className="admin-skeleton skeleton-heading" />
              {[0, 1, 2].map((j) => (
                <span
                  className="admin-skeleton skeleton-finance-item"
                  key={j}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
