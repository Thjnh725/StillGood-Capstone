"use client";
import { useId } from "react";
import { money, num } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { validateRevenueRange } from "./revenue-range";
import { VnDateInput } from "./vn-date-input";
export function SellerRevenuePanel() {
  const { range, setRange, revenue } = useMarketplace();
  const fromId = useId();
  const toId = useId();
  const errorId = useId();
  const rangeError = validateRevenueRange(range);
  const maxFrom = range.to || undefined;
  const minTo = range.from || undefined;
  const total = revenue.reduce((a, r) => a + num(r.revenue), 0);
  const peak = Math.max(0, ...revenue.map((r) => num(r.revenue)));
  return (
    <section className="panel">
      <div className="form-grid">
        <div className={rangeError ? "field field-invalid" : "field"}>
          <label htmlFor={fromId}>Từ ngày</label>
          <VnDateInput
            id={fromId}
            label="Từ ngày"
            value={range.from}
            max={maxFrom}
            aria-invalid={rangeError ? true : undefined}
            aria-describedby={rangeError ? errorId : undefined}
            onChange={(from) => setRange({ ...range, from })}
          />
        </div>
        <div className={rangeError ? "field field-invalid" : "field"}>
          <label htmlFor={toId}>Đến ngày</label>
          <VnDateInput
            id={toId}
            label="Đến ngày"
            value={range.to}
            min={minTo}
            aria-invalid={rangeError ? true : undefined}
            aria-describedby={rangeError ? errorId : undefined}
            onChange={(to) => setRange({ ...range, to })}
          />
        </div>
      </div>
      {rangeError && (
        <p id={errorId} className="field-error" role="alert" style={{ marginBottom: 14 }}>
          {rangeError}
        </p>
      )}
      <div className="revenue-summary">
        <div className="revenue-total">
          <span>Doanh thu hàng hóa trong kỳ</span>
          <strong>{money(total)}</strong>
          <small>Không gồm phí vận chuyển · đã trừ hoàn tiền</small>
        </div>
        <div className="revenue-total secondary-stat">
          <span>Trung bình doanh thu mỗi ngày có đơn</span>
          <strong>
            {money(revenue.length ? Math.round(total / revenue.length) : 0)}
          </strong>
        </div>
        <div className="revenue-total secondary-stat">
          <span>Ngày có doanh thu cao nhất</span>
          <strong>{money(peak)}</strong>
        </div>
      </div>
      {!rangeError && !revenue.length && (
        <p>Chưa có doanh thu hàng hóa trong khoảng thời gian này.</p>
      )}
    </section>
  );
}
