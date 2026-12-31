export interface AddressApiDto {
  maDiaChi?: number;
  MaDiaChi?: number;
  id?: number;
  maNguoiMua?: number;
  MaNguoiMua?: number;
  diaChi?: string;
  DiaChi?: string;
  tenNguoiNhan?: string;
  TenNguoiNhan?: string;
  sdt?: string;
  SDT?: string;
  macDinh?: boolean | number | string;
  MacDinh?: boolean | number | string;
  kinhDo?: number | null;
  KinhDo?: number | null;
  viDo?: number | null;
  ViDo?: number | null;
  trangThai?: string;
  TrangThai?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Address {
  id: number;
  buyerId: number;
  address: string;
  recipientName: string;
  phone: string;
  isDefault: boolean;
  longitude: number | null;
  latitude: number | null;
}

export interface AddressInput {
  diaChi: string;
  tenNguoiNhan: string;
  sdt: string;
  macDinh: boolean;
  kinhDo?: number | null;
  viDo?: number | null;
}
