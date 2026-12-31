import { normalizeSellerProductsResponse, normalizeSellerLot } from '../src/features/products/mappers/sellerProductMappers';
const fs = require('node:fs');
const fixture = process.env.STILLGOOD_BAKERY_FIXTURE;
const live = fixture ? describe : describe.skip;
live('bakery demo: Mobile Seller contracts from local database', () => {
  it('maps 4 stores, 12 products each, correct category/images and 24 lots each', () => {
    const data = JSON.parse(fs.readFileSync(fixture!, 'utf8').replace(/^\uFEFF/, ''));
    expect(data.sellers).toHaveLength(4);
    const categories = new Map<number,string>(data.categories.map((c: any) => [c.maDanhMuc, c.tenDanhMuc]));
    for (const seller of data.sellers) {
      const lots = seller.lots.map(normalizeSellerLot);
      expect(lots).toHaveLength(24);
      expect(lots.filter((l: any) => l.trangThai === 'EXPIRED')).toHaveLength(3);
      const byProduct = new Map<number, any[]>();
      for (const lot of lots) byProduct.set(lot.maSanPham, [...(byProduct.get(lot.maSanPham) ?? []), lot]);
      const products = normalizeSellerProductsResponse(seller.page, categories, byProduct);
      expect(products.items).toHaveLength(12);
      for (const product of products.items) {
        expect(product.maCuaHang).toBe(seller.storeId);
        expect(product.tenDanhMuc).toBe('Bánh ngọt');
        expect(product.hinhAnhChinh).toMatch(/^https:\/\//);
        expect(product.lots).toHaveLength(2);
        for (const lot of product.lots ?? []) {
          expect(lot.soLuongHienTai).toBeGreaterThan(0);
          expect(lot.donGiaHienTai).toBeLessThanOrEqual(product.giaGoc);
        }
      }
    }
  });
});
