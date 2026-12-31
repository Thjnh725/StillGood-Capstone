import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

const now = Date.parse('2026-11-18T01:00:00Z'); // 08:00 Vietnam
function render(deadlineMs, expiryMs) {
  const source = fs.readFileSync(new URL('../features/cart/pickup-slot-picker.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const slots = [
    { maKhungGio: 1, gioBatDau: '07:00', gioKetThuc: '08:00' },
    { maKhungGio: 2, gioBatDau: '07:00', gioKetThuc: '09:00' },
    { maKhungGio: 3, gioBatDau: '15:00', gioKetThuc: '16:00' },
  ];
  let state = 0;
  const exports = {};
  class FixedDate extends Date { static now() { return now; } }
  vm.runInNewContext(compiled, { exports, Date: FixedDate, require(name) {
    if (name === 'react/jsx-runtime') return jsx;
    if (name === 'react') return { ...React, useEffect() {}, useState(initial) {
      state++;
      return [state === 1 ? '2026-11-19' : state === 3
        ? { '1|2026-11-19': { slots, error: '' } } : initial, () => {}];
    } };
    if (name === '../../lib/api') return { num: Number, str: String };
    throw new Error(name);
  } });
  return renderToStaticMarkup(React.createElement(exports.PickupSlotPicker, { storeId: 1, deadlineMs, expiryMs }));
}
function disabled(html, slot) {
  const input = html.match(new RegExp(`<input[^>]*name="khungGio-1"[^>]*value="${slot}"[^>]*>`));
  assert.ok(input, `slot ${slot} rendered`);
  return input[0].includes('disabled');
}
test('24h pickup window disables a slot crossing the deadline and later slots', () => {
  const html = render(now + 24 * 3600_000);
  assert.equal(disabled(html, 1), false);
  assert.equal(disabled(html, 2), true);
  assert.equal(disabled(html, 3), true);
});
test('48h pickup window allows tomorrow slots but expiry takes precedence', () => {
  const html = render(now + 48 * 3600_000);
  assert.equal(disabled(html, 3), false);
  const expiring = render(now + 48 * 3600_000, now + 24 * 3600_000);
  assert.equal(disabled(expiring, 1), true);
  assert.equal(disabled(expiring, 2), true);
});
