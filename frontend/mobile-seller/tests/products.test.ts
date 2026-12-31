import {
  normalizeSellerLot,
  normalizeSellerProduct,
  normalizeSellerProductsResponse,
  pickSellerProductImage,
  sortSellerLots,
} from '../src/features/products/mappers/sellerProductMappers';
import { resolveImageUrl } from '../src/shared/utils/imageUrl';

describe('Seller Product & Lot Mappers (API V2)', () => {
  it('maps hinhAnh and anhPhu from GET /api/products/mine to cover and gallery fields', () => {
    const rawResponse = {
      page: 1,
      pageSize: 30,
      total: 25,
      items: [
        {
          maSanPham: 2834,
          maDanhMuc: 1,
          maCuaHang: 46,
          tenSanPham: 'Mì Hảo Hảo Big 100g',
          donViTinh: 'gói',
          hinhAnh: 'products/tiki_d6370d67f2fbf4bf635069560b536584.png',
          anhPhu: ['products/extra_1.jpg'],
          giaGoc: 15400,
          trangThai: 'ACTIVE',
        },
        {
          maSanPham: 2835,
          maDanhMuc: 4,
          maCuaHang: 46,
          tenSanPham: 'Bánh Quy Đũa',
          hinhAnh: null,
          anhPhu: ['https://cdn.example.com/cookies.jpg'],
          giaGoc: 19000,
          trangThai: 'ACTIVE',
        },
      ],
    };

    const categories = new Map<number, string>([
      [1, 'Sữa & Sản phẩm từ sữa'],
      [4, 'Bánh kẹo & Đồ khô'],
    ]);

    const normalized = normalizeSellerProductsResponse(rawResponse, categories);
    expect(normalized.totalCount).toBe(25);
    expect(normalized.items[0]?.hinhAnh).toBe('products/tiki_d6370d67f2fbf4bf635069560b536584.png');
    expect(normalized.items[0]?.hinhAnhChinh).toBe('products/tiki_d6370d67f2fbf4bf635069560b536584.png');
    expect(normalized.items[0]?.tenDanhMuc).toBe('Sữa & Sản phẩm từ sữa');
    expect(resolveImageUrl(normalized.items[0]?.hinhAnhChinh, 'https://api.example.test')).toBe(
      'https://api.example.test/api/files/images/products/tiki_d6370d67f2fbf4bf635069560b536584.png',
    );

    expect(normalized.items[1]?.hinhAnhChinh).toBe('https://cdn.example.com/cookies.jpg');
    expect(normalized.items[1]?.tenDanhMuc).toBe('Bánh kẹo & Đồ khô');
  });

  it('supports legacy hinhAnhChinh field and blank string trimming', () => {
    expect(
      pickSellerProductImage({ hinhAnh: '   ', hinhAnhChinh: 'products/legacy.jpg' }),
    ).toBe('products/legacy.jpg');
    expect(pickSellerProductImage({ hinhAnh: '', anhPhu: [] })).toBeNull();
  });

  it('normalizes GET /api/lots nested price object and stock fields', () => {
    const lot = normalizeSellerLot({
      maLo: 4620,
      maSanPham: 2834,
      maLoCuaNguoiBan: 'LOT-001',
      soLuongNhap: 30,
      soLuongTon: 18,
      hanSuDung: '2026-11-29T04:55:36Z',
      trangThai: 'ACTIVE',
      price: {
        giaGoc: 851000,
        giaBan: 554787,
        phanTramGiam: 34.81,
      },
    });

    expect(lot.soLuongBanDau).toBe(30);
    expect(lot.soLuongHienTai).toBe(18);
    expect(lot.donGiaGoc).toBe(851000);
    expect(lot.donGiaHienTai).toBe(554787);
    expect(lot.phanTramGiamGia).toBe(34.81);
  });

  it('prefers active in-stock future lots ahead of expired or empty lots', () => {
    const now = Date.parse('2026-11-12T00:00:00Z');
    const lots = sortSellerLots(
      [
        normalizeSellerLot({
          maLo: 1,
          maSanPham: 10,
          soLuongTon: 5,
          hanSuDung: '2026-11-10T00:00:00Z',
          trangThai: 'ACTIVE',
          price: { giaGoc: 10000, giaBan: 5000, phanTramGiam: 50 },
        }),
        normalizeSellerLot({
          maLo: 2,
          maSanPham: 10,
          soLuongTon: 0,
          hanSuDung: '2026-11-15T00:00:00Z',
          trangThai: 'ACTIVE',
          price: { giaGoc: 10000, giaBan: 7000, phanTramGiam: 30 },
        }),
        normalizeSellerLot({
          maLo: 3,
          maSanPham: 10,
          soLuongTon: 8,
          hanSuDung: '2026-11-20T00:00:00Z',
          trangThai: 'ACTIVE',
          price: { giaGoc: 10000, giaBan: 6000, phanTramGiam: 40 },
        }),
      ],
      now,
    );

    expect(lots[0]?.maLo).toBe(3);

    const product = normalizeSellerProduct(
      { maSanPham: 10, maCuaHang: 1, maDanhMuc: 1, tenSanPham: 'Test', giaGoc: 10000 },
      undefined,
      lots,
    );
    expect(product.lots?.[0]?.donGiaHienTai).toBe(6000);
  });
});
