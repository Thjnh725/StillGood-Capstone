import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowDownToLine, Check, ChevronDown, Search } from "lucide-react";
import { money } from "../../lib/api";
import { searchBanks, validateWithdrawal, withdrawalPayload, WITHDRAWAL_BANKS, type WithdrawalDraft } from "./withdrawal-utils";

function BankSelect({ id, value, onChange, invalid, describedBy, disabled }: {
  id: string; value: string; onChange: (value: string) => void; invalid: boolean; describedBy?: string; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const popupId = useId();
  const selected = WITHDRAWAL_BANKS.find(bank => bank.code === value);
  const options = searchBanks(query);
  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  return <div className="wallet-bank-select" ref={root} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} onKeyDown={event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const buttons = Array.from(root.current?.querySelectorAll<HTMLButtonElement>(".wallet-bank-option") ?? []);
      if (!open || !buttons.length) return;
      event.preventDefault();
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(current + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    }
  }}>
    <button type="button" id={id} className={`wallet-bank-trigger${selected ? "" : " placeholder"}`} ref={trigger} disabled={disabled} aria-invalid={invalid || undefined} aria-describedby={describedBy} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? popupId : undefined} onClick={() => { setQuery(""); setOpen(!open); }}>
      <span>{selected?.name ?? "Chọn ngân hàng"}</span><ChevronDown size={17} aria-hidden />
    </button>
    {open && <div className="wallet-bank-popup" id={popupId} role="dialog" aria-label="Chọn ngân hàng">
      <div className="wallet-bank-search"><Search size={16} aria-hidden /><input ref={search} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Tìm tên hoặc mã ngân hàng" aria-label="Tìm ngân hàng theo tên hoặc mã" /></div>
      <ul className="wallet-bank-options" aria-label="Danh sách ngân hàng">
        {options.map(bank => <li key={bank.code}><button type="button" className="wallet-bank-option" aria-pressed={value === bank.code} onClick={() => { onChange(bank.code); close(); }}><span><b>{bank.name}</b><small>{bank.code}</small></span>{value === bank.code && <Check size={16} aria-hidden />}</button></li>)}
      </ul>
      {!options.length && <p className="small" role="status">Không tìm thấy ngân hàng phù hợp.</p>}
    </div>}
  </div>;
}

const emptyDraft: WithdrawalDraft = { amount: "", bank: "", account: "", holder: "" };
export function WalletWithdrawalForm({ available, busy, disabled, onSubmit }: {
  available: number; busy: boolean; disabled: boolean; onSubmit: (payload: ReturnType<typeof withdrawalPayload>) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<WithdrawalDraft>(emptyDraft);
  const [touched, setTouched] = useState<Partial<Record<keyof WithdrawalDraft, boolean>>>({});
  const [attempted, setAttempted] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const baseId = useId();
  const errors = validateWithdrawal(draft, available);
  const errorFor = (key: keyof WithdrawalDraft) => attempted || touched[key] ? errors[key] : undefined;
  const update = (key: keyof WithdrawalDraft, value: string) => setDraft(current => ({ ...current, [key]: value }));
  const blur = (key: keyof WithdrawalDraft) => setTouched(current => ({ ...current, [key]: true }));
  const errorNode = (key: keyof WithdrawalDraft) => errorFor(key) && <span className="field-error" id={`${baseId}-${key}-error`} role="alert">{errorFor(key)}</span>;
  const inputProps = (key: keyof WithdrawalDraft) => ({
    id: `${baseId}-${key}`, "aria-invalid": !!errorFor(key) || undefined,
    "aria-describedby": errorFor(key) ? `${baseId}-${key}-error` : undefined,
    disabled: busy || disabled, onBlur: () => blur(key),
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || disabled) return;
    setAttempted(true);
    if (Object.keys(errors).length) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if (await onSubmit(withdrawalPayload(draft))) { setDraft(emptyDraft); setAttempted(false); setTouched({}); }
  }
  return <form ref={form} className="form-grid wallet-withdraw-form" noValidate onSubmit={submit} aria-labelledby={`${baseId}-title`}>
    <h3 id={`${baseId}-title`}>Yêu cầu rút tiền</h3>
    <p className="small">Số dư khả dụng chỉ bị trừ khi quản trị viên xác nhận đã chi tiền.</p>
    <label className={`field${errorFor("amount") ? " field-invalid" : ""}`} htmlFor={`${baseId}-amount`}>
      Số tiền muốn rút
      <input {...inputProps("amount")} name="soTien" type="number" inputMode="numeric" min={200000} max={available} step={1} required placeholder="200.000" value={draft.amount} onChange={event => update("amount", event.target.value)} aria-describedby={[`${baseId}-amount-hint`, inputProps("amount")["aria-describedby"]].filter(Boolean).join(" ")} />
      <span className="small" id={`${baseId}-amount-hint`}>Tối thiểu 200.000đ · Khả dụng: {money(available)}</span>
      {errorNode("amount")}
    </label>
    <div className="wallet-recipient-row">
      <div className={`field${errorFor("bank") ? " field-invalid" : ""}`}>
        <label htmlFor={`${baseId}-bank`}>Ngân hàng</label>
        <BankSelect id={`${baseId}-bank`} value={draft.bank} disabled={busy || disabled} invalid={!!errorFor("bank")} describedBy={inputProps("bank")["aria-describedby"]} onChange={value => { update("bank", value); blur("bank"); }} />
        {errorNode("bank")}
      </div>
      <label className={`field${errorFor("account") ? " field-invalid" : ""}`} htmlFor={`${baseId}-account`}>
        Số tài khoản
        <input {...inputProps("account")} name="soTaiKhoan" type="text" inputMode="numeric" autoComplete="off" maxLength={19} required placeholder="Nhập số tài khoản" value={draft.account} onChange={event => update("account", event.target.value)} />
        {errorNode("account")}
      </label>
    </div>
    <label className={`field${errorFor("holder") ? " field-invalid" : ""}`} htmlFor={`${baseId}-holder`}>
      Tên chủ tài khoản
      <input {...inputProps("holder")} name="tenChuTaiKhoan" type="text" autoComplete="name" maxLength={100} required placeholder="NGUYEN VAN D" value={draft.holder} onChange={event => update("holder", event.target.value.toLocaleUpperCase("vi-VN"))} aria-describedby={[`${baseId}-holder-hint`, inputProps("holder")["aria-describedby"]].filter(Boolean).join(" ")} />
      <span className="small" id={`${baseId}-holder-hint`}>Nhập đúng tên chủ tài khoản đã đăng ký với ngân hàng.</span>
      {errorNode("holder")}
    </label>
    <div className="actions"><button type="submit" className="primary" disabled={busy || disabled}><ArrowDownToLine size={16} aria-hidden />{busy ? "Đang gửi…" : "Yêu cầu rút tiền"}</button></div>
  </form>;
}
