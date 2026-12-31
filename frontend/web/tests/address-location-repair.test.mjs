import './helpers/register-ts-resolve.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { coordinates } from '../features/stores/store-discovery.ts';
test('checkout location repair saves only buyer-selected coordinates and refreshes evaluation', async () => {
  const state=[], calls=[], events=[]; let cursor=0;
  const MapPicker=()=>null, exports={}; let refreshed=0;
  const source=fs.readFileSync(new URL('../features/checkout/address-location-repair.tsx',import.meta.url),'utf8');
  vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,{
    exports, Error, Event, window:{dispatchEvent:e=>events.push(e.type)},
    require(name){
      if(name==='react/jsx-runtime')return jsx;
      if(name==='react')return {useState(initial){const index=cursor++; if(!(index in state))state[index]=initial; return [state[index],v=>{state[index]=v}];}};
      if(name.includes('address-map-picker'))return {AddressMapPicker:MapPicker};
      if(name.includes('store-discovery'))return {coordinates};
      return {num:Number,str:v=>String(v??''),send:async(...args)=>calls.push(args)};
    },
  });
  const address={maDiaChi:9,diaChi:'123 Road, Ward, City',tenNguoiNhan:'Test Buyer',sdt:'0900000000',macDinh:false,viDo:null,kinhDo:null};
  function render(){cursor=0;return exports.AddressLocationRepair({address,onSaved:async()=>{refreshed++}});}
  function nodes(node){return !node?[]:Array.isArray(node)?node.flatMap(nodes):typeof node==='object'?[node,...nodes(node.props?.children)]:[];}
  let tree=render();
  assert.equal(calls.length,0);
  nodes(tree).find(n=>n.type==='button').props.onClick(); tree=render();
  let save=nodes(tree).find(n=>n.props?.children==='Lưu vị trí đã chọn');
  assert.equal(save.props.disabled,true);
  nodes(tree).find(n=>n.type===MapPicker).props.onChange({latitude:10.7,longitude:106.6}); tree=render();
  save=nodes(tree).find(n=>n.props?.children==='Lưu vị trí đã chọn'); assert.equal(save.props.disabled,false);
  save.props.onClick(); for(let i=0;i<8;i++)await Promise.resolve();
  assert.equal(calls[0][0],'/api/addresses/9'); assert.equal(calls[0][1],'PUT');
  assert.equal(calls[0][2].diaChi,address.diaChi); assert.equal(calls[0][2].viDo,10.7); assert.equal(calls[0][2].kinhDo,106.6);
  assert.equal(address.viDo,null); assert.equal(refreshed,1); assert.deepEqual(events,['stillgood:fulfillment-updated']);
});
