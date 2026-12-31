"use client";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Globe, Info, Lock } from "lucide-react";
import { PromoModal } from "./promo-ui";
import {
  discountFor,
  describeOffer,
  formatVnd,
  shippingCover,
  validateDraft,
  type DiscountKind,
  type OfferType,
  type DraftErrors,
  type VoucherDraft,
} from "./voucher-utils";

// ---------------------------------------------------------------------------------------------------------------
// Presentation + client-side validation only. The API re-validates every rule, prices every order, and alone
// decides who funds a discount: a promotion made here is ALWAYS platform-wide and platform-funded (the API enforces
// it), so there is deliberately no scope or funding field: it is shown read-only and nothing about it is sent.
// ---------------------------------------------------------------------------------------------------------------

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
  const sampleId = useId();
  const free = d.loai === "FREESHIP";
  const [orderSample, setOrderSample] = useState(300000);
  const [feeSample, setFeeSample] = useState(30000);
  // For a free-shipping code the sample is the shipping fee, not the order value.
  const sample = free ? feeSample : orderSample;
  const setSample = free ? setFeeSample : setOrderSample;
  const discount = free ? shippingCover(d, feeSample) : discountFor(d, orderSample);
  const eligible = sample >= d.donToiThieu;
  return (
    <aside className="promo-preview" aria-label="Xem trước khuyến mãi">
      <h3>Xem trước khuyến mãi</h3>
      <section>
        <h4>Khách hàng nhận</h4>
        <p className="promo-offer">{free ? describeOffer(d) : d.kind === "SO_TIEN" ? `Giảm ${formatVnd(d.giaTri)}` : `Giảm ${d.giaTri || 0}%`}</p>
        {d.kind === "PHAN_TRAM" && <p className="promo-sub">{d.capped ? `Tối đa ${formatVnd(d.giamToiDa)}` : "Không giới hạn mức giảm"}</p>}
        <p className="promo-sub">{d.donToiThieu > 0 ? <>Cho đơn từ <b>{formatVnd(d.donToiThieu)}</b></> : "Áp dụng cho mọi đơn hàng"}</p>
      </section>
      <section>
        <h4>Ví dụ đơn hàng</h4>
        <div className="promo-field promo-preview-input">
          <label htmlFor={sampleId}>{free ? "Phí vận chuyển của đơn mẫu" : "Giá trị hàng của đơn mẫu"}</label>
          <span className="promo-affix">
            <input id={sampleId} inputMode="numeric" autoComplete="off" value={sample ? sample.toLocaleString("vi-VN") : ""} placeholder="0" onChange={(e) => setSample(Number(e.target.value.replace(/\D/g, "")) || 0)} />
            <em aria-hidden>₫</em>
          </span>
        </div>
        <dl className="promo-sample">
          <dt>{free ? "Phí vận chuyển mẫu" : "Đơn hàng mẫu"}</dt>
          <dd>{formatVnd(sample)}</dd>
          <dt>Khuyến mãi</dt>
          <dd>{discount > 0 ? `−${formatVnd(discount)}` : formatVnd(0)}</dd>
          <dt>Khách thanh toán</dt>
          <dd>{formatVnd(sample - discount)}</dd>
        </dl>
        {!free && !eligible && (
          <p className="promo-sub" role="status">
            Đơn mẫu chưa đạt mức tối thiểu {formatVnd(d.donToiThieu)} nên chưa được giảm.
          </p>
        )}
        {eligible && d.kind === "PHAN_TRAM" && d.capped && Math.round((sample * d.giaTri) / 100) > d.giamToiDa && (
          <p className="promo-sub" role="status">
            Mức giảm đã chạm trần {formatVnd(d.giamToiDa)}.
          </p>
        )}
        <p className="promo-sub">Chưa tính phí vận chuyển. Đây chỉ là bản xem trước; hệ thống tự tính số tiền thật khi khách thanh toán.</p>
      </section>
      <section>
        <h4>
          Chi phí khuyến mãi <span className="promo-chip">Sàn tài trợ 100%</span>
        </h4>
        <dl className="promo-sample">
          <dt>Sàn tài trợ</dt>
          <dd>{formatVnd(discount)}</dd>
          <dt>Người bán chịu</dt>
          <dd>{formatVnd(0)}</dd>
        </dl>
        <p className="promo-note">
          <Info size={15} aria-hidden /> Người bán nhận đủ tiền hàng; sàn bù phần giảm giá.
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

  function setLoai(loai: OfferType) {
    if (editing || loai === d.loai) return;
    // Starting values that make sense for the new type (free shipping: "free, up to 30.000 ₫", no minimum order).
    setD((cur) =>
      loai === "FREESHIP"
        ? { ...cur, loai, kind: "PHAN_TRAM", giaTri: 100, capped: true, giamToiDa: 30000, donToiThieu: 0 }
        : { ...cur, loai, kind: "PHAN_TRAM", giaTri: 10, capped: true, giamToiDa: 50000, donToiThieu: 100000 },
    );
  }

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
  const free = d.loai === "FREESHIP";
  const lockNote = "Không thể thay đổi mức giảm sau khi khuyến mãi đã phát sinh lượt sử dụng.";
  return (
    <div className="promo-page promo-form-page">
      <nav className="promo-crumbs" aria-label="Breadcrumb">
        <button type="button" onClick={onCancel}>Khuyến mãi toàn sàn</button>
        <ChevronRight size={14} aria-hidden />
        <span aria-current="page">{editing ? "Chỉnh sửa khuyến mãi" : "Tạo khuyến mãi"}</span>
      </nav>
      <div className="promo-head">
        <div>
          <h2>{editing ? "Chỉnh sửa khuyến mãi toàn sàn" : "Tạo khuyến mãi toàn sàn"}</h2>
          <p>{editing ? "Cập nhật ưu đãi áp dụng cho mọi cửa hàng trên Stillgood." : "Thiết lập ưu đãi áp dụng cho mọi cửa hàng trên Stillgood."}</p>
        </div>
      </div>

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
          <Section title="Thông tin cơ bản">
            <Field label="Tên chương trình" required={!editing} error={errors.ten} hint="Giúp nhận ra chương trình trong danh sách.">
              {(p) => <input {...p} value={d.ten} maxLength={100} placeholder="Sale cuối tuần" onChange={(ev) => set("ten", ev.target.value)} />}
            </Field>
            <Field label="Mã khuyến mãi" required error={errors.ma} hint={editing ? "Không thể đổi mã sau khi đã tạo." : "Khách hàng nhập mã này khi thanh toán."}>
              {(p) => (
                <input {...p} value={d.ma} disabled={editing} maxLength={30} placeholder="SALE20" autoCapitalize="characters" spellCheck={false} className="promo-code-input" onChange={(ev) => set("ma", ev.target.value.replace(/\s/g, "").toUpperCase())} />
              )}
            </Field>
            <Field label="Mô tả">
              {(p) => <textarea {...p} rows={2} value={d.moTa} maxLength={255} placeholder="Không bắt buộc" onChange={(ev) => set("moTa", ev.target.value)} />}
            </Field>
          </Section>

          <Section title="Thiết lập ưu đãi">
            <Segmented
              label="Loại ưu đãi"
              value={d.loai}
              disabled={editing}
              onChange={setLoai}
              options={[
                { id: "GIAM_GIA", text: "Giảm giá đơn hàng" },
                { id: "FREESHIP", text: "Miễn phí vận chuyển" },
              ]}
            />
            <p className="promo-sub">
              {editing
                ? "Không thể đổi loại ưu đãi sau khi đã tạo."
                : free
                  ? "Chỉ giảm phí vận chuyển của đơn giao tận nơi; không giảm tiền hàng. Khách chọn mã này ở nhóm \"Miễn phí vận chuyển\" khi thanh toán."
                  : "Giảm trực tiếp vào tiền hàng của đơn."}
            </p>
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
              <Field label={free ? (percent ? "Mức giảm phí vận chuyển" : "Số tiền giảm phí vận chuyển") : percent ? "Mức giảm" : "Số tiền giảm"} required error={errors.giaTri}>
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

          <Section title="Phạm vi & nguồn tài trợ">
            <div className="promo-funding" role="group" aria-label="Phạm vi và nguồn tài trợ (không thể thay đổi)">
              <div>
                <b>
                  <Globe size={15} aria-hidden /> Phạm vi: Toàn sàn
                </b>
                <span>Áp dụng cho các đơn hàng đủ điều kiện trên Stillgood.</span>
              </div>
              <div>
                <b>Nguồn tài trợ: Sàn tài trợ 100%</b>
                <span>Người bán không chịu chi phí khuyến mãi.</span>
              </div>
            </div>
            <p className="promo-readonly-note">
              <Lock size={14} aria-hidden /> Khuyến mãi do quản trị viên tạo luôn là toàn sàn và do sàn tài trợ; các thông tin này không thể thay đổi.
            </p>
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
              <Field label="Bắt đầu" required error={errors.tuNgay} hint="Định dạng DD/MM/YYYY và HH:mm (24 giờ).">
                {(p) => (
                  <div className="promo-datetime">
                    <input {...p} value={d.tuNgay} disabled={started} inputMode="numeric" placeholder="DD/MM/YYYY" maxLength={10} onChange={(ev) => set("tuNgay", ev.target.value)} />
                    <input value={d.tuGio} disabled={started} inputMode="numeric" placeholder="HH:mm" maxLength={5} aria-label="Giờ bắt đầu" onChange={(ev) => set("tuGio", ev.target.value)} />
                  </div>
                )}
              </Field>
              <Field label="Kết thúc" required error={errors.denNgay || errors.thoiGian}>
                {(p) => (
                  <div className="promo-datetime">
                    <input {...p} value={d.denNgay} inputMode="numeric" placeholder="DD/MM/YYYY" maxLength={10} onChange={(ev) => set("denNgay", ev.target.value)} />
                    <input value={d.denGio} inputMode="numeric" placeholder="HH:mm" maxLength={5} aria-label="Giờ kết thúc" onChange={(ev) => set("denGio", ev.target.value)} />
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
        <PromoModal title="Xác nhận tạo khuyến mãi" onClose={() => setConfirming(false)}>
          <dl className="promo-detail promo-confirm">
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
              <dt>Phạm vi</dt>
              <dd>Toàn sàn</dd>
            </div>
            <div>
              <dt>Nguồn tài trợ</dt>
              <dd>Sàn tài trợ 100%</dd>
            </div>
          </dl>
          <p className="promo-note confirm">
            <Info size={15} aria-hidden /> Chi phí giảm giá phát sinh từ chương trình này do sàn chịu, người bán không bị trừ tiền.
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
        </PromoModal>
      )}
    </div>
  );
}
