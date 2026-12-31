import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import * as icons from 'lucide-react';

const exports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../features/checkout/online-payment-choice.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports, require: name => {
  if (name === 'react/jsx-runtime') return jsx;
  if (name === 'lucide-react') return icons;
  throw new Error(name);
} });

function buttons(tree) { return tree.props.children[1].props.children; }
test('online payment starts collapsed and only exposes gateways allowed by the API', () => {
  const calls = [];
  const tree = exports.OnlinePaymentChoice({ allowed: ['PAYOS', 'CASH'], selected: 'CASH', onSelect: value => calls.push(value) });
  assert.equal(tree.type, 'details');
  assert.equal(tree.props.open, undefined);
  assert.equal(buttons(tree).length, 1);
  assert.equal(buttons(tree)[0].key, 'PAYOS');
  assert.deepEqual(calls, []);
  assert.equal(exports.OnlinePaymentChoice({ allowed: ['CASH'], selected: 'CASH', onSelect() {} }), null);
});
test('opening the group does not select a gateway; explicit choices retain backend payment codes', () => {
  const calls = [];
  const tree = exports.OnlinePaymentChoice({ allowed: ['MOMO', 'PAYOS'], selected: 'PAYOS', onSelect: value => calls.push(value) });
  assert.equal(tree.props.children[0].type, 'summary');
  assert.equal(tree.props.children[0].props.onClick, undefined);
  assert.deepEqual(calls, []);
  const choices = buttons(tree);
  assert.equal(choices[1].props['aria-pressed'], true);
  choices.forEach(choice => { assert.equal(choice.props.type, 'button'); choice.props.onClick(); });
  assert.deepEqual(calls, ['MOMO', 'PAYOS']);
});
