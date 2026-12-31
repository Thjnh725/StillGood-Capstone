import type {
  SellerProduct,
  SellerProductLot,
  SellerProductsResponse,
} from '../hooks/useSellerProducts';

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function finiteNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => nonEmptyString(item))
    .filter((item): item is string => item !== null);
}

/**
 * Chuẩn hóa dữ liệu lô hàng từ API V2 (`soLuongTon`, `soLuongNhap`, `price.{giaGoc,giaBan,phanTramGiam}`)
 * lẫn định dạng cũ (`soLuongHienTai`, `donGiaGoc`, `donGiaHienTai`, `phanTramGiamGia`).
 */
export function normalizeSellerLot(raw: any): SellerProductLot {
  const price = raw?.price && typeof raw.price === 'object' ? raw.price : undefined;
  const basePrice = finiteNumber(raw?.donGiaGoc ?? price?.giaGoc ?? raw?.giaGoc, 0);
  const currentPrice = finiteNumber(
    raw?.donGiaHienTai ?? price?.giaBan ?? raw?.giaBan ?? raw?.giaBanThuCong,
    basePrice,
  );
  const discount = finiteNumber(
    raw?.phanTramGiamGia ?? price?.phanTramGiam ?? raw?.phanTramGiam ?? raw?.phanTramGiamThuCong,
    0,
  );

  return {
    maLo: finiteNumber(raw?.maLo, 0),
    maSanPham: finiteNumber(raw?.maSanPham, 0),
    maLoCuaNguoiBan: nonEmptyString(raw?.maLoCuaNguoiBan),
    soLuongBanDau: finiteNumber(raw?.soLuongBanDau ?? raw?.soLuongNhap, 0),
    soLuongHienTai: finiteNumber(raw?.soLuongHienTai ?? raw?.soLuongTon, 0),
    ngaySanXuat: nonEmptyString(raw?.ngaySanXuat),
    hanSuDung: typeof raw?.hanSuDung === 'string' ? raw.hanSuDung : '',
    loaiHanSuDung: nonEmptyString(raw?.loaiHanSuDung) ?? undefined,
    ngayHanSuDungTrenNhan: nonEmptyString(raw?.ngayHanSuDungTrenNhan) ?? undefined,
    maChinhSachHanSuDung: nonEmptyString(raw?.maChinhSachHanSuDung) ?? undefined,
    donGiaGoc: basePrice,
    donGiaHienTai: currentPrice,
    phanTramGiamGia: discount,
    trangThai: nonEmptyString(raw?.trangThai),
  };
}

export function sortSellerLots(lots: SellerProductLot[], nowMs: number = Date.now()): SellerProductLot[] {
  return [...lots].sort((a, b) => {
    const aActive =
      (a.trangThai === 'ACTIVE' || !a.trangThai) &&
      a.soLuongHienTai > 0 &&
      Date.parse(a.hanSuDung) > nowMs;
    const bActive =
      (b.trangThai === 'ACTIVE' || !b.trangThai) &&
      b.soLuongHienTai > 0 &&
      Date.parse(b.hanSuDung) > nowMs;

    if (aActive !== bActive) return aActive ? -1 : 1;

    const aExp = Date.parse(a.hanSuDung);
    const bExp = Date.parse(b.hanSuDung);
    if (Number.isFinite(aExp) && Number.isFinite(bExp) && aExp !== bExp) {
      return aExp - bExp;
    }
    return a.maLo - b.maLo;
  });
}

/**
 * Lấy ảnh đại diện đầu tiên hợp lệ của sản phẩm từ `hinhAnh` (API V2),
 * fallback sang `hinhAnhChinh` hoặc ảnh phụ đầu tiên nếu có.
 */
export function pickSellerProductImage(raw: any): string | null {
  const main = nonEmptyString(raw?.hinhAnh) ?? nonEmptyString(raw?.hinhAnhChinh);
  if (main) return main;
  const extra = stringArray(raw?.anhPhu);
  if (extra[0]) return extra[0];
  const legacyExtra = stringArray(raw?.danhSachHinhAnh);
  return legacyExtra[0] ?? null;
}

export function normalizeSellerProduct(
  raw: any,
  categoryNameMap?: ReadonlyMap<number, string>,
  fetchedLots?: SellerProductLot[],
): SellerProduct {
  const maDanhMuc = finiteNumber(raw?.maDanhMuc, 0);
  const anhPhu = stringArray(raw?.anhPhu);
  const legacyExtra = stringArray(raw?.danhSachHinhAnh);
  const gallery = anhPhu.length > 0 ? anhPhu : legacyExtra;
  const coverImage = pickSellerProductImage(raw);

  const rawLots = Array.isArray(raw?.lots)
    ? raw.lots.map(normalizeSellerLot)
    : fetchedLots;

  const isActive =
    typeof raw?.trangThai === 'boolean'
      ? raw.trangThai
      : String(raw?.trangThai ?? '').toUpperCase() === 'ACTIVE';

  return {
    maSanPham: finiteNumber(raw?.maSanPham, 0),
    maCuaHang: finiteNumber(raw?.maCuaHang, 0),
    tenSanPham: typeof raw?.tenSanPham === 'string' ? raw.tenSanPham : '',
    moTa: nonEmptyString(raw?.moTa),
    giaGoc: finiteNumber(raw?.giaGoc, 0),
    donViTinh: nonEmptyString(raw?.donViTinh),
    hinhAnh: nonEmptyString(raw?.hinhAnh),
    hinhAnhChinh: coverImage,
    anhPhu: gallery,
    danhSachHinhAnh: gallery,
    maDanhMuc,
    tenDanhMuc:
      nonEmptyString(raw?.tenDanhMuc) ?? categoryNameMap?.get(maDanhMuc) ?? null,
    trangThai: isActive,
    lots: rawLots ? sortSellerLots(rawLots) : undefined,
  };
}

export function normalizeSellerProductsResponse(
  raw: any,
  categoryNameMap?: ReadonlyMap<number, string>,
  lotsByProductId?: ReadonlyMap<number, SellerProductLot[]>,
): SellerProductsResponse {
  const rawItems = Array.isArray(raw?.items) ? raw.items : [];
  const items = rawItems.map((item: any) => {
    const productId = finiteNumber(item?.maSanPham, 0);
    return normalizeSellerProduct(item, categoryNameMap, lotsByProductId?.get(productId));
  });

  return {
    items,
    totalCount: finiteNumber(raw?.totalCount ?? raw?.total, items.length),
    page: finiteNumber(raw?.page, 1),
    pageSize: finiteNumber(raw?.pageSize, 30),
  };
}
