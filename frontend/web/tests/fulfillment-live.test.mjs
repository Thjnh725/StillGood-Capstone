import './helpers/register-ts-resolve.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import * as api from '../lib/api.ts';
const fixtureFile = process.env.B2_HTTP_CLIENT_FIXTURE;
test('Web renders real isolated B2 responses without changing selection or hiding reasons', { skip: !fixtureFile }, async () => {
  const fixture = JSON.parse(fs.readFileSync(fixtureFile, 'utf8'));
  assert.match(fixture.url, /^http:\/\/localhost:\d+$/);
  const response = await fetch(fixture.url+'/api/shipping/evaluate', { method: 'POST',
    headers: { Authorization: 'Bearer '+fixture.token, 'Content-Type': 'application/json' }, body: JSON.stringify(fixture.request) });
  assert.equal(response.status, 200);
  const current = await response.json(); assert.equal(current.mode, 'ENFORCE');
  const exports = {};
  const source = fs.readFileSync(new URL('../features/checkout/fulfillment-options.tsx', import.meta.url), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, Set, require: name => name === 'react/jsx-runtime' ? jsx : api,
  });
  for (const result of [current, ...fixture.artifacts.map(a => a.evaluation)]) {
    const before = JSON.stringify(result.options);
    const html = renderToStaticMarkup(exports.FulfillmentOptions({ options: result.options, selected: 'STANDARD' }));
    assert.match(html, /Tiêu chuẩn · Đang chọn/);
    assert.match(html, /Hỏa tốc/); assert.match(html, /Nhận tại cửa hàng/);
    for (const option of result.options) {
      if (option.etaSource === 'INTERNAL_ESTIMATE' && option.etaTo) assert.match(html, /Ước tính nội bộ/);
      for (const reason of option.reasons) assert.ok(html.includes(reason.message.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#x27;')), reason.code);
    }
    assert.equal(JSON.stringify(result.options), before);
  }
});
