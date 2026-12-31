import assert from "node:assert/strict";
import test from "node:test";
import { coordinates, distanceKm, discoverStores } from "../features/stores/store-discovery.ts";
import { store } from "../lib/api.ts";
const origin={latitude:0,longitude:0};
const shops=[
  {id:1,name:"Cửa hàng Đậu",address:"A",latitude:0,longitude:0.01,categories:[{id:3,name:"Đồ khô",count:2}]},
  {id:2,name:"Xa",address:"B",latitude:0,longitude:1,categories:[{id:3,name:"Đồ khô",count:1}]},
  {id:3,name:"Chưa có vị trí",address:"C",latitude:null,longitude:null,categories:[{id:3,name:"Đồ khô",count:1}]},
  {id:4,name:"Rau",address:"D",latitude:0,longitude:0.005,categories:[{id:4,name:"Rau củ",count:1}]},
];
test("distance validates missing and out-of-range coordinates without treating them as zero",()=>{
  for(const pair of [[null,null],["",1],[91,1],[1,181],[true,1],["  ",1],[NaN,1]])assert.equal(coordinates(...pair),null);
  assert.deepEqual(coordinates("0","0"),origin);
  assert.equal(distanceKm(origin,origin),0);
  assert.equal(distanceKm(origin,null),null);
  assert.ok(Math.abs(distanceKm(origin,{latitude:0,longitude:1})-111.195)<0.01);
});
test("distance, product category and accent-insensitive search combine correctly",()=>{
  assert.deepEqual(discoverStores(shops,origin,3,3,"dau","nearest").map(x=>x.shop.id),[1]);
  assert.deepEqual(discoverStores(shops,origin,null,null,"","nearest").map(x=>x.shop.id),[4,1,2,3]);
  assert.deepEqual(discoverStores(shops,origin,1,null,"","nearest").map(x=>x.shop.id),[4]);
  assert.deepEqual(discoverStores(shops,null,1,null,"","nearest"),[]);
});
test("store API mapping preserves real metadata and nullable coordinates",()=>{
  const s=store({maCuaHang:1,tenCuaHang:"Shop",viDo:null,kinhDo:0,soSanPham:2,danhMuc:[{maDanhMuc:3,tenDanhMuc:"Đồ khô",soSanPham:2}]});
  assert.equal(s.latitude,null);assert.equal(s.longitude,0);assert.equal(s.productCount,2);
  assert.deepEqual(s.categories,[{id:3,name:"Đồ khô",count:2}]);
});
