"use client";
import { SellerPageHeader } from "../../components/ui/seller-page-header";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Info, Lock } from "lucide-react";
import { Modal } from "../../components/ui/modal";
import { VOUCHER_EXPIRY_GROUPS, voucherExpiryLabel } from "../../../../../lib/voucher-expiry";
import {
  parseDateTime,
  discountFor,
  formatVnd,
  validateDraft,
  type DiscountKind,
  type DraftErrors,
  type VoucherDraft,
} from "./voucher-utils";

// ---------------------------------------------------------------------------------------------------------------
// Presentation + client-side validation only. The API re-validates every rule, prices every order, and alone
// decides who funds a discount: nothing here is trusted for money, and there is deliberately no funding field.
// ---------------------------------------------------------------------------------------------------------------

import { PromotionDateTimePicker, displayDate, readDate } from "./promotion-date-time-picker";

interface FieldProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
}

// A real <label for>, with the hint and the error wired to the control (aria-describedby / aria-invalid).
function Field({
  label,
  required,
  error,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: ReactNode;
  children: (props: FieldProps) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`promo-field${error ? " invalid" : ""}`}>
      <label htmlFor={id}>
        {label}
        {required && <span className="promo-req" aria-hidden> *</span>}
      </label>
      {children({ id, "aria-describedby": describedBy, ...(error ? { "aria-invalid": true as const } : {}) })}
      {hint && <p className="promo-hint" id={hintId}>{hint}</p>}
      {error && <p className="promo-error" id={errorId} role="alert">{error}</p>}
    </div>
  );
}

// Whole-number input with Vietnamese thousands separators. Keeps a plain, never-negative number in state.
function MoneyInput({ value, onChange, disabled, unit = "₫", ...aria }: { value: number; onChange: (n: number) => void; disabled?: boolean; unit?: string } & FieldProps) {
  return (
    <span className="promo-affix">
      <input
        {...aria}
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
        value={value ? value.toLocaleString("vi-VN") : ""}
        placeholder="0"
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 0)}
      />
      <em aria-hidden>{unit}</em>
    </span>
  );
}

// Native radios (so the keyboard just works) dressed as a segmented control.
function Segmented<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: { id: T; text: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  const name = useId();
  return (
    <div className="promo-segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.id} className={value === o.id ? "on" : ""}>
          <input type="radio" name={name} className="sr-only" checked={value === o.id} disabled={disabled} onChange={() => onChange(o.id)} />
          {o.text}
        </label>
      ))}
    </div>
  );
}

// "No limit" is an explicit choice, never an empty box.
function LimitChoice({ legend, limited, onLimited, noLimitText, disabled, error, children }: { legend: string; limited: boolean; onLimited: (v: boolean) => void; noLimitText: string; disabled?: boolean; error?: string; children: (props: FieldProps) => ReactNode }) {
  const name = useId();
  const valueId = useId();
  const errorId = `${valueId}-error`;
  return (
    <fieldset className={`promo-limit${error ? " invalid" : ""}`}>
      <legend>{legend}</legend>
      <label className={!limited ? "on" : ""}>
        <input type="radio" name={name} checked={!limited} disabled={disabled} onChange={() => onLimited(false)} /> {noLimitText}
      </label>
      <label className={limited ? "on" : ""}>
        <input type="radio" name={name} checked={limited} disabled={disabled} onChange={() => onLimited(true)} /> Giới hạn
        {limited && <span className="promo-limit-value">{children({ id: valueId, "aria-describedby": error ? errorId : undefined, ...(error ? { "aria-invalid": true as const } : {}) })}</span>}
      </label>
      {error && <p className="promo-error" id={errorId} role="alert">{error}</p>}
    </fieldset>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="promo-card" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  );
}

export function PromotionPreview({ d }: { d: VoucherDraft }) {
  const sample = Math.max(200000, d.donToiThieu);
  const discount = discountFor(d, sample);
  return (
    <aside className="promo-preview" aria-label="Xem trước khuyến mãi">
      <h3>Xem trước khuyến mãi</h3>
      <section>
        <h4>Khách hàng nhận</h4>
        <p className="promo-sub">{voucherExpiryLabel(d.apDungCanHan ? d.nhomHanSuDung : [])}</p>
        <p className="promo-offer">{d.kind === "SO_TIEN" ? `Giảm ${formatVnd(d.giaTri)}` : `Giảm ${d.giaTri || 0}%`}</p>
        {d.kind === "PHAN_TRAM" && <p className="promo-sub">{d.capped ? `Tối đa ${formatVnd(d.giamToiDa)}` : "Không giới hạn mức giảm"}</p>}
        <p className="promo-sub">{d.donToiThieu > 0 ? <>Cho đơn từ <b>{formatVnd(d.donToiThieu)}</b></> : "Áp dụng cho mọi đơn hàng"}</p>
      </section>
      <section>
        <h4>Ví dụ đơn hàng</h4>
        <dl className="promo-sample">
          <dt>{d.apDungCanHan ? "Giá trị hàng thuộc nhóm đã chọn" : "Giá trị đơn"}</dt>
          <dd>{formatVnd(sample)}</dd>
          <dt>Khách được giảm</dt>
          <dd>{formatVnd(discount)}</dd>
        </dl>
      </section>
      <section>
        <h4>
          Chi phí khuyến mãi <span className="promo-chip">Cửa hàng tài trợ</span>
        </h4>
        <dl className="promo-sample">
          <dt>Cửa hàng tài trợ</dt>
          <dd>{formatVnd(discount)}</dd>
          <dt>Sàn tài trợ</dt>
          <dd>{formatVnd(0)}</dd>
        </dl>
        <p className="promo-note">
          <Info size={15} aria-hidden /> Khoản giảm giá này do cửa hàng tài trợ và sẽ được khấu trừ khi đối soát doanh thu.
        </p>
      </section>
    </aside>
  );
}

export function VoucherForm({
  initial,
  editing,
  locked,
  started,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  initial: VoucherDraft;
  editing: boolean;
  // The program already has customers: its offer (kind, amount, cap) is frozen by the API.
  locked: boolean;
  // The program already began: its start time is frozen by the API.
  started: boolean;
  busy: boolean;
  error: string;
  onSubmit: (d: VoucherDraft) => void;
  onCancel: () => void;
}) {
  const [d, setD] = useState(initial);
  const [attempted, setAttempted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const lockId = useId();
  const startLockId = useId();
  const set = <K extends keyof VoucherDraft>(key: K, value: VoucherDraft[K]) => setD((cur) => ({ ...cur, [key]: value }));
  const errors: DraftErrors = useMemo(() => (attempted ? validateDraft(d, editing, started) : {}), [attempted, d, editing, started]);

  function setSchedule(key: "tuNgay" | "tuGio" | "denNgay" | "denGio", value: string) {
    setD(cur => {
      const next = { ...cur, [key]: value };
      const start = parseDateTime(next.tuNgay, next.tuGio);
      const end = parseDateTime(next.denNgay, next.denGio);
      if ((key === "tuNgay" || key === "tuGio") && start && end && end < start) {
        const adjusted = new Date(start.getTime());
        next.denNgay = displayDate(adjusted);
        next.denGio = `${String(adjusted.getHours()).padStart(2, "0")}:${String(adjusted.getMinutes()).padStart(2, "0")}`;
      }
      return next;
    });
  }
  const today = displayDate(new Date());
  const earliestEnd = new Date(readDate(d.tuNgay).getTime());
  const [startHour, startMinute] = d.tuGio.split(":").map(Number);
  earliestEnd.setHours(startHour, startMinute, 0, 0);
  const endMinTime = d.denNgay === displayDate(earliestEnd)
    ? `${String(earliestEnd.getHours()).padStart(2, "0")}:${String(earliestEnd.getMinutes()).padStart(2, "0")}` : undefined;

  function setKind(kind: DiscountKind) {
    if (locked || kind === d.kind) return;
    // Sensible starting values for the other mode, instead of carrying a "10" over as 10 ₫.
    setD((cur) => ({ ...cur, kind, giaTri: kind === "PHAN_TRAM" ? 10 : 20000, donToiThieu: kind === "PHAN_TRAM" ? 100000 : Math.max(cur.donToiThieu, 50000) }));
  }

  function submit() {
    setAttempted(true);
    const found = validateDraft(d, editing, started);
    if (Object.keys(found).length > 0) {
      // Move focus to the first problem so keyboard and screen-reader users land on it.
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset.invalid input')?.focus());
      return;
    }
    if (editing) onSubmit(d);
    else setConfirming(true);
  }

  const percent = d.kind === "PHAN_TRAM";
  const lockNote = "Không thể thay đổi mức giảm sau khi khuyến mãi đã phát sinh lượt sử dụng.";
  return (
    <div className="promo-page promo-form-page">
      <nav className="promo-crumbs" aria-label="Breadcrumb">
        <button type="button" onClick={onCancel}>Khuyến mãi</button>
        <ChevronRight size={14} aria-hidden />
        <span aria-current="page">{editing ? "Chỉnh sửa khuyến mãi" : "Tạo khuyến mãi"}</span>
      </nav>
      <SellerPageHeader
        title={editing ? "Chỉnh sửa khuyến mãi" : "Tạo khuyến mãi"}
        description={editing ? "Cập nhật ưu đãi dành cho khách hàng của cửa hàng." : "Thiết lập ưu đãi dành cho khách hàng của cửa hàng."}
      />

      <div className="promo-layout">
        <form
          ref={formRef}
          className="promo-form"
          noValidate
          onSubmit={(ev) => {
            ev.preventDefault();
            submit();
          }}
        >
          <Section title="Thông tin khuyến mãi">
            <Field label="Tên chương trình" required error={errors.ten} hint="Chỉ bạn nhìn thấy tên này.">
              {(p) => <input {...p} value={d.ten} maxLength={100} placeholder="Mừng cuối tuần" onChange={(ev) => set("ten", ev.target.value)} />}
            </Field>
            <Field label="Mã khuyến mãi" required error={errors.ma} hint={editing ? "Không thể đổi mã sau khi đã tạo." : "Khách hàng sẽ nhập mã này khi thanh toán."}>
              {(p) => (
                <input {...p} value={d.ma} disabled={editing} maxLength={30} placeholder="SALE20" autoCapitalize="characters" spellCheck={false} className="promo-code-input" onChange={(ev) => set("ma", ev.target.value.replace(/\s/g, "").toUpperCase())} />
              )}
            </Field>
            <Field label="Mô tả">
              {(p) => <textarea {...p} rows={2} value={d.moTa} maxLength={255} placeholder="Không bắt buộc" onChange={(ev) => set("moTa", ev.target.value)} />}
            </Field>
          </Section>

          <Section title="Sản phẩm được áp dụng">
            <label className="promo-expiry-option"><input type="radio" name="expiryScope" checked={!d.apDungCanHan} disabled={locked} onChange={() => set("apDungCanHan", false)} /> Tất cả sản phẩm của cửa hàng</label>
            <label className="promo-expiry-option"><input type="radio" name="expiryScope" checked={!!d.apDungCanHan} disabled={locked} onChange={() => setD(cur => ({ ...cur, apDungCanHan: true, nhomHanSuDung: cur.nhomHanSuDung?.length ? cur.nhomHanSuDung : ["TODAY", "DAY1_3"] }))} /> Chỉ hàng thuộc nhóm cận hạn</label>
            {d.apDungCanHan && <fieldset className="promo-expiry-groups" disabled={locked}>
              <legend>Nhóm hạn sử dụng</legend>
              {VOUCHER_EXPIRY_GROUPS.map(([id, text]) => <label className="promo-expiry-option" key={id}><input type="checkbox" checked={(d.nhomHanSuDung || []).includes(id)} onChange={ev => set("nhomHanSuDung", ev.target.checked ? [...(d.nhomHanSuDung || []), id] : (d.nhomHanSuDung || []).filter(g => g !== id))} />{text}</label>)}
              <p className="promo-hint">Chỉ tính đơn tối thiểu và tiền giảm trên hàng thuộc nhóm đã chọn tại lúc thanh toán. Không áp dụng cho hàng hết hạn.</p>
            </fieldset>}
            {errors.nhomHanSuDung && <p className="promo-error" role="alert">{errors.nhomHanSuDung}</p>}
          </Section>
          <Section title="Thiết lập ưu đãi">
            <Segmented
              label="Loại giảm"
              value={d.kind}
              disabled={locked}
              onChange={setKind}
              options={[
                { id: "PHAN_TRAM", text: "Giảm theo %" },
                { id: "SO_TIEN", text: "Giảm số tiền" },
              ]}
            />
            {locked && (
              <p className="promo-lock" id={lockId}>
                <Lock size={14} aria-hidden /> {lockNote}
              </p>
            )}
            <div className="promo-cols">
              <Field label={percent ? "Mức giảm" : "Số tiền giảm"} required error={errors.giaTri}>
                {(p) =>
                  percent ? (
                    <span className="promo-affix">
                      <input {...p} aria-describedby={[p["aria-describedby"], locked ? lockId : null].filter(Boolean).join(" ") || undefined} inputMode="decimal" autoComplete="off" disabled={locked} value={d.giaTri || ""} onChange={(ev) => set("giaTri", Number(ev.target.value.replace(/[^\d.]/g, "")) || 0)} />
                      <em aria-hidden>%</em>
                    </span>
                  ) : (
                    <MoneyInput {...p} aria-describedby={[p["aria-describedby"], locked ? lockId : null].filter(Boolean).join(" ") || undefined} value={d.giaTri} disabled={locked} onChange={(n) => set("giaTri", n)} />
                  )
                }
              </Field>
              <Field label="Đơn hàng tối thiểu" required hint="Bắt buộc, từ 0 đến 100.000.000 đ." error={errors.donToiThieu}>
                {(p) => <MoneyInput {...p} value={d.donToiThieu} onChange={(n) => set("donToiThieu", n)} />}
              </Field>
            </div>
            {percent && (
              <LimitChoice legend="Giảm tối đa" limited={d.capped} onLimited={(v) => set("capped", v)} noLimitText="Không giới hạn" disabled={locked} error={errors.giamToiDa}>
                {(p) => <MoneyInput {...p} value={d.giamToiDa} disabled={locked} onChange={(n) => set("giamToiDa", n)} />}
              </LimitChoice>
            )}
          </Section>

          <Section title="Giới hạn sử dụng">
            <LimitChoice legend="Tổng lượt sử dụng" limited={d.limited} onLimited={(v) => set("limited", v)} noLimitText="Không giới hạn" error={errors.soLuong}>
              {(p) => (
                <span className="promo-affix">
                  <input {...p} inputMode="numeric" autoComplete="off" value={d.soLuong || ""} onChange={(ev) => set("soLuong", Number(ev.target.value.replace(/\D/g, "")) || 0)} />
                  <em aria-hidden>lượt</em>
                </span>
              )}
            </LimitChoice>
            <Field label="Mỗi khách hàng" error={errors.moiNguoiToiDa}>
              {(p) => (
                <span className="promo-affix narrow">
                  <input {...p} inputMode="numeric" autoComplete="off" value={d.moiNguoiToiDa || ""} onChange={(ev) => set("moiNguoiToiDa", Number(ev.target.value.replace(/\D/g, "")) || 0)} />
                  <em aria-hidden>lượt</em>
                </span>
              )}
            </Field>
          </Section>

          <Section title="Thời gian áp dụng">
            {started && (
              <p className="promo-lock" id={startLockId}>
                <Lock size={14} aria-hidden /> Không thể đổi thời gian bắt đầu vì khuyến mãi đã bắt đầu.
              </p>
            )}
            <div className="promo-cols">
              <Field label="Bắt đầu" required error={errors.tuNgay}>
                {(p) => (
                  <div className="promo-datetime">
                    <PromotionDateTimePicker {...p} kind="date" value={d.tuNgay} label={"Ng\u00e0y b\u1eaft \u0111\u1ea7u"} disabled={started} min={!started ? today : undefined} onChange={value => setSchedule("tuNgay", value)} />
                    <PromotionDateTimePicker kind="time" value={d.tuGio} label="Giờ bắt đầu" disabled={started} onChange={value => setSchedule("tuGio", value)} />
                  </div>
                )}
              </Field>
              <Field label="Kết thúc" required error={errors.denNgay || errors.thoiGian}>
                {(p) => (
                  <div className="promo-datetime">
                    <PromotionDateTimePicker {...p} kind="date" value={d.denNgay} label={"Ng\u00e0y k\u1ebft th\u00fac"} min={displayDate(earliestEnd)} onChange={value => setSchedule("denNgay", value)} />
                    <PromotionDateTimePicker kind="time" value={d.denGio} label="Giờ kết thúc" min={endMinTime} onChange={value => setSchedule("denGio", value)} />
                  </div>
                )}
              </Field>
            </div>
          </Section>

          {error && (
            <p className="warning" role="alert">
              {error}
            </p>
          )}
          <div className="promo-actions">
            <button type="button" className="secondary" onClick={onCancel}>
              Hủy
            </button>
            <button className="primary" disabled={busy}>
              {busy ? "Đang lưu…" : editing ? "Lưu thay đổi" : "Tạo khuyến mãi"}
            </button>
          </div>
        </form>
        <PromotionPreview d={d} />
      </div>

      {confirming && (
        <Modal title="Xác nhận tạo khuyến mãi" onClose={() => setConfirming(false)}>
          <dl className="promo-detail promo-confirm">
            <div><dt>Sản phẩm áp dụng</dt><dd>{voucherExpiryLabel(d.apDungCanHan ? d.nhomHanSuDung : [])}</dd></div>
            <div>
              <dt>Giảm</dt>
              <dd>{percent ? `${d.giaTri}%` : formatVnd(d.giaTri)}</dd>
            </div>
            {percent && (
              <div>
                <dt>Tối đa</dt>
                <dd>{d.capped ? formatVnd(d.giamToiDa) : "Không giới hạn"}</dd>
              </div>
            )}
            <div>
              <dt>Đơn tối thiểu</dt>
              <dd>{d.donToiThieu > 0 ? formatVnd(d.donToiThieu) : "Không yêu cầu"}</dd>
            </div>
            <div>
              <dt>Nguồn tài trợ</dt>
              <dd>Cửa hàng</dd>
            </div>
          </dl>
          <p className="promo-note confirm">
            <Info size={15} aria-hidden /> Chi phí giảm giá phát sinh từ chương trình này sẽ do cửa hàng chịu.
          </p>
          <div className="dialog-actions">
            <button type="button" className="secondary" onClick={() => setConfirming(false)}>
              Quay lại
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                onSubmit(d);
              }}
            >
              Xác nhận tạo
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
