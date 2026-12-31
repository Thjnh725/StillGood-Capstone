// Opt-in contract check using REAL API responses captured by Verify-Demo.ps1.
// No password or JWT is persisted in the snapshot; this is not device visual QA.
import { categoriesFromApi, productPageFromApi, productDetailFromApi } from '../src/features/products/mappers/productMappers';
import { resolveImageUrl } from '../src/shared/ui/RemoteImage';
const fs = require('node:fs');
const fixture = process.env.STILLGOOD_BAKERY_FIXTURE;
const live = fixture ? describe : describe.skip;
live('bakery demo: Mobile Buyer contracts from local database', () => {
  it('maps the global category and 48 priced products with source images', () => {
    const data = JSON.parse(fs.readFileSync(fixture!, 'utf8').replace(/^\uFEFF/, ''));
    const categories = categoriesFromApi(data.categories);
    const bakery = categories.filter(c => c.name === 'Bánh ngọt');
    expect(bakery).toHaveLength(1);
    const page = productPageFromApi(data.catalog);
    expect(page.total).toBe(48); expect(page.items).toHaveLength(48);
    for (const product of page.items) {
      expect(product.categoryId).toBe(bakery[0]!.id);
      expect(product.price).toBeGreaterThan(0);
      expect(product.price).toBeLessThanOrEqual(product.originalPrice);
      expect(resolveImageUrl(product.image)).toMatch(/^https:\/\//);
      expect(product.soldCount).toBe(0);
    }
  });
  it('maps only buyable lots, preserving expiry and actual server prices', () => {
    const data = JSON.parse(fs.readFileSync(fixture!, 'utf8').replace(/^\uFEFF/, ''));
    const detail = productDetailFromApi(data.detail);
    expect(detail.lots.length).toBeGreaterThan(0);
    expect(detail.description).toContain('SG-BAKERY-V1');
    for (const lot of detail.lots) {
      expect(lot.price).toBeGreaterThan(0);
      expect(lot.stock).toBeGreaterThan(0);
      expect(Date.parse(lot.expiry)).toBeGreaterThan(Date.parse(data.capturedAt));
    }
  });
});
