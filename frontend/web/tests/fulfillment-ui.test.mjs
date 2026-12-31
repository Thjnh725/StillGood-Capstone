import './helpers/register-ts-resolve.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
const api = await import('../lib/api.ts');
test('delivery estimates show Vietnam calendar days while pickup retains its time slot', () => {
  const eta = { etaFrom: '2026-11-16T14:01:00Z', etaTo: '2026-11-16T18:01:00Z', canSelect: true };
  const delivery = renderToStaticMarkup(exports.FulfillmentOptions({ options: [{ ...eta, method: 'EXPRESS' }], selected: 'EXPRESS', mode: 'DELIVERY', onSelect: () => {} }));
  assert.match(delivery, /16\/11 – 17\/11/);
  assert.doesNotMatch(delivery, /21:01|01:01/);
  const pickup = renderToStaticMarkup(exports.FulfillmentOptions({ options: [{ ...eta, method: 'STORE_PICKUP' }], selected: 'STORE_PICKUP', mode: 'STORE_PICKUP', onSelect: () => {} }));
  assert.match(pickup, /\d{2}:\d{2} – (?:\d{2}\/\d{2} )?\d{2}:\d{2}/);
});
const exports = {};
const source = fs.readFileSync(new URL('../features/checkout/fulfillment-options.tsx', import.meta.url), 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText, {
  exports, Set,
  require: name => name === 'react/jsx-runtime' ? jsx : name === '../../lib/api' ? api : (() => { throw new Error(name); })(),
});
test('delivery options display server status, source, fee and rejection reason without changing selected method', () => {
  const options = [{ method: 'STANDARD', status: 'INELIGIBLE', payableFee: 15000, etaFrom: '2026-11-14T00:00:00Z', etaTo: '2026-11-15T00:00:00Z', etaSource: 'INTERNAL_ESTIMATE', reasons: [{ code: 'ETA_REACHES_EXPIRY', message: 'ETA vượt hạn sử dụng', maLoList: [1] }] },
    { method: 'EXPRESS', status: 'UNCONFIRMED', payableFee: 20000, reasons: [{ code: 'SAFETY_POLICY_MISSING', message: 'Chưa có chính sách thời gian sử dụng', maLoList: [1] }] }];
  const before = JSON.stringify(options);
  const html = renderToStaticMarkup(exports.FulfillmentOptions({ options, selected: 'STANDARD' }));
  assert.match(html, /Tiêu chuẩn · Đang chọn/);
  assert.match(html, /Không đủ điều kiện/); assert.match(html, /Chưa thể xác nhận/);
  assert.match(html, /Ước tính nội bộ/); assert.match(html, /ETA vượt hạn sử dụng/);
  assert.doesNotMatch(html, /Đề xuất/);
  assert.equal(JSON.stringify(options), before);
});
test('API errors retain the refreshed evaluation contract for confirmation conflicts', () => {
  const details = { options: [], confirmation: 'new-server-fingerprint' };
  const error = new api.ApiError('Xác nhận lại', 409, 'FULFILLMENT_RECONFIRM', details);
  assert.equal(error.code, 'FULFILLMENT_RECONFIRM'); assert.equal(error.details, details);
});

test('clicking eligible cards selects explicitly, blocked cards cannot select, pickup opens configuration', () => {
  const options = [
    { method: 'STANDARD', canSelect: true, enforced: true, status: 'CAUTION' },
    { method: 'EXPRESS', canSelect: false, enforced: true, status: 'INELIGIBLE', reasons: [{message:'ETA vượt hạn sử dụng'}] },
    { method: 'STORE_PICKUP', canSelect: false, enforced: true, status: 'UNCONFIRMED', reasons: [{message:'Chọn ngày và khung giờ'}] },
  ];
  const calls = [];
  const tree = exports.FulfillmentOptions({ options, selected: 'STANDARD', onSelect: m => calls.push(m) });
  const nodes = [];
  function walk(n) { if (Array.isArray(n)) n.forEach(walk); else if(n && typeof n === 'object') { nodes.push(n); walk(n.props?.children); } }
  walk(tree);
  const buttons = nodes.filter(n => n.type === 'button');
  assert.equal(buttons.length, 3);
  assert.equal(calls.length, 0);
  assert.equal(buttons[0].props['aria-pressed'], true);
  assert.equal(buttons[0].props.type, 'button');
  buttons[0].props.onClick();
  assert.equal(buttons[1].props.disabled, true);
  buttons[1].props.onClick();
  assert.equal(buttons[2].props.disabled, false);
  buttons[2].props.onClick();
  assert.deepEqual(calls, ['STANDARD', 'STORE_PICKUP']);
  assert.equal(options[2].canSelect, false);
});

test('checkout shows only the active receiving mode and keeps rejection reasons visible', () => {
  const options = [
    { method: 'STANDARD', canSelect: false, enforced: true, status: 'INELIGIBLE', reasons: [{code:'ETA_REACHES_EXPIRY',message:'ETA vượt hạn sử dụng'}] },
    { method: 'EXPRESS', canSelect: true, enforced: true, status: 'CAUTION', payableFee: 32000, etaSource:'INTERNAL_ESTIMATE', reasons: [{code:'ESTIMATED_WEIGHT',message:'Phí tính theo trọng lượng ước tính'}] },
    { method: 'STORE_PICKUP', canSelect: false, enforced: true, status: 'UNCONFIRMED', reasons: [{code:'PICKUP_SLOT_REQUIRED',message:'Chọn ngày và khung giờ'}] },
  ];
  const calls=[];
  const render = mode => renderToStaticMarkup(exports.FulfillmentOptions({ options, selected:'EXPRESS', mode, onSelect:m=>calls.push(m) }));
  const delivery=render('DELIVERY');
  assert.match(delivery,/Tiêu chuẩn/); assert.match(delivery,/Hỏa tốc/);
  assert.match(delivery,/ETA vượt hạn sử dụng/);
  assert.doesNotMatch(delivery,/Nhận tại cửa hàng|Cần lưu ý/);
  assert.doesNotMatch(delivery,/<details[^>]*><summary>Chi tiết ước tính phí và thời gian/);
  assert.doesNotMatch(delivery,/Thời gian giao dự kiến, không phải cam kết giao hàng/);
  const pickup=render('STORE_PICKUP');
  assert.match(pickup,/Nhận tại cửa hàng/); assert.match(pickup,/Chọn ngày và khung giờ/);
  assert.doesNotMatch(pickup,/Tiêu chuẩn|Hỏa tốc/);
  assert.deepEqual(calls,[]);
});
