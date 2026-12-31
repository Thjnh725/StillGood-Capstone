export type LotInput = {
  manufacture: string;
  expiry: string;
  quantity: string;
  discount: string;
  code: string;
};

function validDate(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(parsed.getTime())
    && parsed.toISOString().slice(0, 10) === value;
}

/** HSD is entered as Vietnam local time; NSX is a calendar date as in the Web/API. */
export function parseLotInput(input: LotInput, now: Date, basePrice: number) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.expiry)
      || !validDate(input.expiry.slice(0, 10))
      || Number(input.expiry.slice(11, 13)) > 23 || Number(input.expiry.slice(14, 16)) > 59)
    throw new Error('Hạn dùng phải có dạng YYYY-MM-DDTHH:mm (giờ Việt Nam).');
  const expiry = new Date(`${input.expiry}:00+07:00`);
  if (!Number.isFinite(expiry.getTime()) || expiry <= now) throw new Error('Hạn dùng phải ở tương lai.');
  if (input.manufacture && (!validDate(input.manufacture) || input.manufacture > now.toISOString().slice(0, 10)))
    throw new Error('Ngày sản xuất phải hợp lệ và không sau ngày nhập kho.');
  const quantity = Number(input.quantity);
  const discount = Number(input.discount);
  if (!input.quantity.trim() || !Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 2147483647)
    throw new Error('Số lượng phải là số nguyên dương.');
  if (!input.discount.trim() || !Number.isFinite(discount) || discount < 0 || discount > 100)
    throw new Error('Mức giảm phải từ 0 đến 100%.');
  if (!input.code.trim() || input.code.trim().length > 100) throw new Error('Nhập mã lô (tối đa 100 ký tự).');
  if (!Number.isSafeInteger(basePrice) || basePrice <= 0) throw new Error('Giá gốc phải là số nguyên dương.');
  return {
    ngaySanXuat: input.manufacture ? `${input.manufacture}T00:00:00Z` : undefined,
    ngayNhap: now.toISOString(),
    hanSuDung: expiry.toISOString(),
    soLuong: quantity,
    phanTramGiamGia: discount,
    donGiaBan: Math.round(basePrice * (1 - discount / 100)),
    maLoCuaNguoiBan: input.code.trim(),
  };
}
