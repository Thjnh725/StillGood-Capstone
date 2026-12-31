import type { Address, AddressApiDto } from '../types/address';
import { addressPoint } from '../address-location';

export function addressFromApi(raw: AddressApiDto): Address {
  const point = addressPoint(raw.viDo ?? raw.ViDo, raw.kinhDo ?? raw.KinhDo);
  const isDefault =
    raw.macDinh === true ||
    raw.MacDinh === true ||
    raw.macDinh === 1 ||
    raw.MacDinh === 1 ||
    raw.macDinh === '1' ||
    raw.MacDinh === '1';

  return {
    id: Number(raw.maDiaChi ?? raw.MaDiaChi ?? raw.id ?? 0),
    buyerId: Number(raw.maNguoiMua ?? raw.MaNguoiMua ?? 0),
    address: String(raw.diaChi ?? raw.DiaChi ?? '').trim(),
    recipientName: String(raw.tenNguoiNhan ?? raw.TenNguoiNhan ?? '').trim(),
    phone: String(raw.sdt ?? raw.SDT ?? '').trim(),
    isDefault,
    longitude: point?.longitude ?? null,
    latitude: point?.latitude ?? null,
  };
}

export function addressesFromApi(list: AddressApiDto[]): Address[] {
  if (!Array.isArray(list)) return [];
  return list.map(addressFromApi);
}
