/** "1.250.000 đ". Tự định dạng để không phụ thuộc Intl của engine. */
export function money(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`;
}
