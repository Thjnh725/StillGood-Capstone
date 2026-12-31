export function parsePickupCode(value: string): { maXacNhan: string; maDonHang?: number; qrPayload?: string } {
  const valueTrimmed = value.trim();
  const qr = /^stillgood:pickup:([1-9]\d*):([a-z0-9]{6}|[a-z0-9]{20})$/i.exec(valueTrimmed);
  if (qr) {
    const maDonHang = Number(qr[1]);
    if (!Number.isSafeInteger(maDonHang) || maDonHang > 2147483647) throw new Error('Mã đơn hàng không hợp lệ.');
    const maXacNhan = qr[2]!.toUpperCase();
    return { maDonHang, maXacNhan, qrPayload: `stillgood:pickup:${maDonHang}:${maXacNhan}` };
  }
  if (!/^(?:[a-z0-9]{6}|[a-z0-9]{20})$/i.test(valueTrimmed)) {
    throw new Error('Nhập mã nhận hàng 6 ký tự (hoặc mã cũ 20 ký tự), hoặc quét QR StillGood.');
  }
  return { maXacNhan: valueTrimmed.toUpperCase() };
}

