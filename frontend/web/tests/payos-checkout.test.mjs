import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const url = code => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const source = await readFile(new URL("../features/cart/use-cart-actions.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
  .replaceAll('"../../lib/api"', JSON.stringify(url(`export class ApiError extends Error {} export const raw=x=>x; export const str=x=>String(x??''); export const cart=x=>x; export const request=(...a)=>globalThis.__payos.request(...a); export const send=(...a)=>globalThis.__payos.send(...a);`)))
  .replaceAll('"../../lib/form-data"',JSON.stringify(url('export const data=()=>globalThis.__payos.form;')));
const {useCartActions}=await import(url(js));

for (const method of ["PAYOS","MOMO","CASH","WALLET"]) {
  test(`${method} checkout preserves method and routes online payment to the correct provider`,async()=>{
    const previous=globalThis.window;
    const calls=[]; const navigations=[];
    globalThis.window={location:{href:""}};
    globalThis.__payos={form:{phuongThucThanhToan:method,maYeuCauThanhToan:"stable-checkout-key",maDiaChi:"1","loaiNhanHang-2":"DELIVERY","loaiDichVu-2":"STANDARD"},send:async(path,_verb,body)=>{calls.push({path,body});return path.endsWith("checkout")?{maNhomDonHang:"fixture-group"}:{payUrl:"https://pay.payos.vn/web/test"};}};
    try {
      const actions=useCartActions({session:{role:"Buyer"},seller:false,perform:fn=>fn(),cartRows:[{lotId:7,storeId:2,quantity:1,available:true}],selectedLots:[7],setNotice:()=>{},refreshPrivate:async()=>{},router:{push:p=>navigations.push(p)}});
      await actions.checkout({});
      assert.equal(calls[0].body.phuongThucThanhToan,method);
      assert.equal(calls[0].body.maYeuCauThanhToan,"stable-checkout-key");
      assert.deepEqual(calls[0].body.maLoList,[7]);
      assert.equal("amount" in calls[0].body,false);
      if (["PAYOS","MOMO"].includes(method)) {
        assert.equal(calls[1].path,method==="PAYOS"?"/api/payments/payos":"/api/payments/momo");
        assert.equal(calls[1].body.maNhomDonHang,"fixture-group");
        assert.ok(window.location.href); assert.deepEqual(navigations,[]);
      } else {assert.equal(calls.length,1);assert.deepEqual(navigations,["/don-hang"]);}
    } finally {globalThis.window=previous;delete globalThis.__payos;}
  });
}

test("a payment confirmed during link creation returns to orders without requiring a URL", async()=>{
  const previous=globalThis.window; globalThis.window={location:{href:""}};
  const destinations=[];
  globalThis.__payos={form:{phuongThucThanhToan:"PAYOS",maYeuCauThanhToan:"stable-key",maDiaChi:"1","loaiNhanHang-2":"DELIVERY","loaiDichVu-2":"STANDARD"},send:async path=>path.endsWith("checkout")?{maNhomDonHang:"group"}:{status:"PAID",payUrl:null}};
  try {
    const actions=useCartActions({session:{role:"Buyer"},seller:false,perform:fn=>fn(),cartRows:[{lotId:7,storeId:2,available:true}],selectedLots:[7],refreshPrivate:async()=>{throw new Error("unrelated account API unavailable");},router:{push:p=>destinations.push(p)},setNotice:()=>{}});
    await actions.checkout({});
    assert.deepEqual(destinations,["/don-hang"]);
    assert.equal(window.location.href,"");
  } finally {globalThis.window=previous;delete globalThis.__payos;}
});
