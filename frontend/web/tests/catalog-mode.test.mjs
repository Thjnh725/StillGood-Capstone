import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogDefaults } from '../features/catalog/catalog-mode.ts';
import { buildProductsQuery } from '../features/catalog/load-catalog-page.ts';

test('direct hot-deals entry filters at 40 percent and ranks discounts', () => {
  const mode = catalogDefaults('/tim-kiem');
  assert.deepEqual(mode, { sort: 'discount', onlyDeals: true });
  const url = new URL(buildProductsQuery(1, { sort: mode.sort, minDiscount: mode.onlyDeals ? 40 : undefined }), 'https://example.test');
  assert.equal(url.searchParams.get('sort'), 'discount');
  assert.equal(url.searchParams.get('minDiscount'), '40');
});
test('discovery retains unrestricted default catalog', () => {
  assert.deepEqual(catalogDefaults('/'), { sort: 'featured', onlyDeals: false });
});
test('keyword searches are not silently restricted to hot deals', () => {
  assert.deepEqual(catalogDefaults('/tim-kiem', 'sữa'), { sort: 'featured', onlyDeals: false });
  assert.equal(catalogDefaults('/tim-kiem', '   ').onlyDeals, true);
});
