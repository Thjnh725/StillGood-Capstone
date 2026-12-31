import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildProductsQuery } from '../features/catalog/load-catalog-page.ts';

test('expiry range combines with existing catalog filters and pagination', () => {
  const url = new URL(buildProductsQuery(3, { search: 'milk', categoryId: 2,
    sort: 'discount', minDiscount: 40, minDays: 0, maxDays: 3, expiryLevel: 'URGENT' }), 'https://example.test');
  assert.equal(url.searchParams.get('minDays'), '0');
  assert.equal(url.searchParams.get('maxDays'), '3');
  assert.equal(url.searchParams.get('expiryLevel'), 'URGENT');
  assert.equal(url.searchParams.get('search'), 'milk');
  assert.equal(url.searchParams.get('categoryId'), '2');
  assert.equal(url.searchParams.get('minDiscount'), '40');
  assert.equal(url.searchParams.get('page'), '3');
});

test('unfiltered callers retain the existing request contract', () => {
  assert.equal(buildProductsQuery(1), '/api/products?page=1&pageSize=20');
});
