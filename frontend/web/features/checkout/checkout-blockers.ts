type Option = { maCuaHang?: unknown; method?: unknown; enforced?: unknown; canSelect?: unknown };
type Group = { storeId: number; storeName: string; method: string; service: string; pickupReady: boolean };

export function checkoutBlockers(input: {
  groups: Group[]; options: Option[]; methods: { code?: unknown; enabled?: unknown }[];
  hasAddress: boolean; loading: boolean; evaluated: boolean; evaluationError?: string;
  unavailable: boolean; busy: boolean; voucherPending: boolean; calculatingFee: boolean;
}) {
  const reasons: string[] = [];
  if (input.busy) reasons.push('Đang xử lý yêu cầu, vui lòng chờ.');
  if (!input.groups.length) reasons.push('Chọn sản phẩm cần mua trong giỏ hàng.');
  if (input.unavailable) reasons.push('Giỏ hàng có sản phẩm không còn khả dụng. Vui lòng kiểm tra lại.');
  if (input.voucherPending) reasons.push('Đang kiểm tra mã giảm giá.');
  if (input.loading) reasons.push('Đang kiểm tra phương thức nhận hàng.');
  else if (input.evaluationError) reasons.push(input.evaluationError);
  else if (!input.evaluated) reasons.push('Chưa tải được phương thức nhận hàng. Vui lòng thử lại.');
  for (const group of input.groups) {
    const pickup = group.method === 'STORE_PICKUP';
    if (!pickup && !input.hasAddress) reasons.push('Chọn địa chỉ nhận hàng.');
    if (!pickup && !group.service) {
      reasons.push(`Chọn giao Tiêu chuẩn hoặc Hỏa tốc cho ${group.storeName}.`);
      continue;
    }
    if (pickup && !group.pickupReady) {
      reasons.push(`Chọn ngày và khung giờ nhận hàng cho ${group.storeName}.`);
      continue;
    }
    const method = pickup ? 'STORE_PICKUP' : group.service;
    const option = input.options.find(o => Number(o.maCuaHang) === group.storeId && o.method === method);
    if (!pickup && input.methods.length && !input.methods.some(m => m.code === method && m.enabled === true))
      reasons.push(`Dịch vụ giao hàng đã chọn chưa được hỗ trợ cho ${group.storeName}.`);
    if (input.evaluated && !input.loading && (!option || (option.enforced !== false && option.canSelect !== true)))
      reasons.push(`Phương thức nhận hàng của ${group.storeName} chưa đủ điều kiện. Xem thông tin bên trên.`);
  }
  if (input.groups.some(group => group.method !== 'STORE_PICKUP') && input.calculatingFee)
    reasons.push('Đang tính phí vận chuyển.');
  return [...new Set(reasons)];
}
