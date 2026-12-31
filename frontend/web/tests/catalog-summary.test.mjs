import assert from 'node:assert/strict';
import test from 'node:test';
import {buildProductsQuery,loadCatalogPage} from '../features/catalog/load-catalog-page.ts';
import {availableProduct,nextProductExpiry} from '../lib/product-availability.ts';
import {createCatalogCache} from '../lib/catalog-cache.ts';

test('catalog renders 20 summaries using three requests and no detail requests', async () => {
  const previousFetch=globalThis.fetch, previousApi=process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL='https://api.test';
  const calls=[];
  const expiry=new Date(Date.now()+86400000).toISOString();
  const cutoff=new Date(Date.now()+60000).toISOString();
  globalThis.fetch=async url => {
    calls.push(url);
    if(url.endsWith('/api/categories')) return Response.json([{maDanhMuc:1,tenDanhMuc:'Đồ hộp'}]);
    if(url.endsWith('/api/stores')) return Response.json([]);
    assert.equal(url,'https://api.test/api/products?page=2&pageSize=20');
    return Response.json({total:100,items:Array.from({length:20},(_,i)=>({
      maSanPham:i+1,maDanhMuc:1,maCuaHang:1,tenSanPham:'Product',giaGoc:100,
      giaHienTai:80,phanTramGiamGia:20,soldCount:12,soLuotDanhGia:3,diemDanhGiaTrungBinh:4,
      bestLot:{maLo:i+50,hanSuDung:expiry,soLuongTon:5,price:80,discount:20,availableUntil:cutoff},
    }))});
  };
  try {
    const result=await loadCatalogPage(2);
    assert.equal(calls.length,3);
    assert.equal(result.products.length,20);
    const p=result.products[0];
    assert.equal(p.lots[0].id,50); assert.equal(p.price,80); assert.equal(p.reviewCount,3);
    assert.equal(p.soldCount,12); assert.equal(p.lots[0].availableUntil,cutoff);
    assert.ok(availableProduct(p,Date.now()));
    assert.equal(availableProduct(p,Date.parse(cutoff)),null);
    assert.equal(nextProductExpiry([p],Date.now()),Date.parse(cutoff));
    const saved=new Map();
    const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
    await createCatalogCache('test',()=>storage).load(2,async()=>result);
    const restored=createCatalogCache('test',()=>storage).read(2).data.products[0];
    assert.equal(restored.lots[0].availableUntil,cutoff);
    assert.equal(availableProduct(restored,Date.parse(cutoff)),null);
  } finally {
    globalThis.fetch=previousFetch;
    if(previousApi===undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL=previousApi;
  }
});

test('buildProductsQuery and loadCatalogPage forward search, category, sort, minDiscount, and favorites ids', async () => {
  assert.equal(buildProductsQuery(1), '/api/products?page=1&pageSize=20');
  assert.equal(buildProductsQuery(1, { sort: 'featured', search: '   ' }), '/api/products?page=1&pageSize=20');
  assert.equal(
    buildProductsQuery(3, { search: ' sữa ', categoryId: 1, sort: 'discount', minDiscount: 40, ids: [5, 12] }),
    '/api/products?page=3&pageSize=20&search=s%E1%BB%AFa&categoryId=1&sort=discount&minDiscount=40&ids=5%2C12',
  );
  assert.equal(buildProductsQuery(1, { ids: [] }), '/api/products?page=1&pageSize=20&ids=');

  const previousFetch = globalThis.fetch, previousApi = process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL = 'https://api.test';
  let requestedProductsUrl = '';
  globalThis.fetch = async (url) => {
    if (String(url).includes('/api/products')) requestedProductsUrl = String(url);
    if (String(url).endsWith('/api/categories')) return Response.json([{ maDanhMuc: 1, tenDanhMuc: 'Sữa' }]);
    if (String(url).endsWith('/api/stores')) return Response.json([]);
    return Response.json({ total: 63, items: [] });
  };
  try {
    const res = await loadCatalogPage(1, { categoryId: 1, sort: 'price', minDiscount: 40 });
    assert.equal(res.total, 63);
    assert.equal(requestedProductsUrl, 'https://api.test/api/products?page=1&pageSize=20&categoryId=1&sort=price&minDiscount=40');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousApi === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = previousApi;
  }
});
