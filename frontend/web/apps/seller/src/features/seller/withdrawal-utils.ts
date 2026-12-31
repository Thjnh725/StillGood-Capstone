// Local bank choices; no account verification is implied by selecting a bank.
export const WITHDRAWAL_BANKS = [
  { code: "VCB", name: "Vietcombank" },
  { code: "MB", name: "MB Bank" },
  { code: "TCB", name: "Techcombank" },
  { code: "BIDV", name: "BIDV" },
  { code: "ICB", name: "VietinBank" },
  { code: "VBA", name: "Agribank" },
  { code: "ACB", name: "ACB" },
  { code: "VPB", name: "VPBank" },
  { code: "TPB", name: "TPBank" },
  { code: "STB", name: "Sacombank" },
  { code: "HDB", name: "HDBank" },
  { code: "VIB", name: "VIB" },
  { code: "SHB", name: "SHB" },
  { code: "MSB", name: "MSB" },
  { code: "OCB", name: "OCB" },
  { code: "EIB", name: "Eximbank" },
  { code: "SEAB", name: "SeABank" },
  { code: "LPB", name: "LPBank" },
  { code: "NAB", name: "Nam A Bank" },
  { code: "BAB", name: "Bac A Bank" },
  { code: "VAB", name: "VietABank" },
  { code: "BVB", name: "BVBank" },
  { code: "NCB", name: "NCB" },
  { code: "KLB", name: "KienlongBank" },
  { code: "PGB", name: "PGBank" },
  { code: "PVCB", name: "PVcomBank" },
  { code: "SGB", name: "Saigonbank" },
  { code: "SCB", name: "SCB" },
  { code: "ABB", name: "ABBANK" },
  { code: "VBB", name: "VietBank" },
  { code: "HSBC", name: "HSBC" },
  { code: "SHINHAN", name: "Shinhan Bank" },
  { code: "WOORI", name: "Woori Bank" },
  { code: "UOB", name: "UOB" },
  { code: "SCVN", name: "Standard Chartered" },
] as const;

export type WithdrawalDraft = { amount: string; bank: string; account: string; holder: string };
export type WithdrawalErrors = Partial<Record<keyof WithdrawalDraft, string>>;
export const normalizeHolder = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleUpperCase("vi-VN");
export const searchBanks = (query: string) => {
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase().replace(/\s/g, "");
  return WITHDRAWAL_BANKS.filter(bank => normalize(`${bank.code} ${bank.name}`).includes(normalize(query)));
};
export function validateWithdrawal(draft: WithdrawalDraft, available: number): WithdrawalErrors {
  const errors: WithdrawalErrors = {};
  const amount = Number(draft.amount);
  if (!draft.amount.trim() || !Number.isSafeInteger(amount) || amount < 200000) errors.amount = "Số tiền rút tối thiểu là 200.000đ, nhập số tiền nguyên.";
  else if (amount > available) errors.amount = "Số tiền rút vượt quá số dư khả dụng.";
  else if (amount > 1000000000) errors.amount = "Mỗi yêu cầu được rút tối đa 1.000.000.000đ.";
  if (!WITHDRAWAL_BANKS.some(bank => bank.code === draft.bank)) errors.bank = "Vui lòng chọn ngân hàng.";
  // Format validation only; ownership must be checked by the payout operator.
  if (!/^\d{6,19}$/.test(draft.account.trim())) errors.account = "Số tài khoản phải gồm 6–19 chữ số.";
  const holder = normalizeHolder(draft.holder);
  if (!holder || !/^[\p{L}\p{M} .'-]+$/u.test(holder) || !/\p{L}/u.test(holder)) errors.holder = "Vui lòng nhập tên chủ tài khoản hợp lệ.";
  else if (holder.length > 100) errors.holder = "Tên chủ tài khoản tối đa 100 ký tự.";
  return errors;
}

// The existing API/admin screen stores and displays one recipient string (max 200 characters).
export function withdrawalPayload(draft: WithdrawalDraft) {
  const bank = WITHDRAWAL_BANKS.find(bank => bank.code === draft.bank);
  if (!bank) throw new Error("Vui lòng chọn ngân hàng.");
  return { soTien: Number(draft.amount), taiKhoanNganHang: `${bank.name} (${bank.code}) | ${draft.account.trim()} | ${normalizeHolder(draft.holder)}` };
}
