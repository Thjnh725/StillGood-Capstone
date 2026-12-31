import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function component(file) {
  const exports = {}, state = [];
  let index = 0;
  const source = fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require(name) {
    if (name === "react") return { useState(initial) {
      const key = index++;
      if (!(key in state)) state[key] = initial;
      return [state[key], next => { state[key] = typeof next === "function" ? next(state[key]) : next; }];
    } };
    if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
    return {};
  } });
  return props => { index = 0; return exports.Field ? exports.Field(props) : exports.StaffLoginForm(props); };
}

function elements(node) {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object") return [];
  return [node, ...elements(node.props?.children)];
}

for (const [name, file, props] of [
  ["seller", "apps/seller/src/components/ui/field.tsx", { label: "Mật khẩu", name: "password", type: "password", defaultValue: " exact password " }],
  ["admin", "apps/admin/src/features/staff-login-form.tsx", { onLogin() {} }],
]) {
  test(`${name}: clicking reveal toggles the input twice without submitting or replacing it`, () => {
    const render = component(file);
    let tree = elements(render(props));
    const input = () => tree.find(node => node.type === "input" && node.props.name === "password");
    const button = () => tree.find(node => node.type === "button" && node.props.className === "password-toggle");
    assert.equal(input().props.type, "password");
    assert.equal(button().props.type, "button");
    let keptFocus = false;
    button().props.onMouseDown({ preventDefault() { keptFocus = true; } });
    assert.equal(keptFocus, true);
    button().props.onClick();
    tree = elements(render(props));
    assert.equal(input().props.type, "text");
    assert.equal(button().props["aria-pressed"], true);
    assert.equal(button().props["aria-label"], "Ẩn mật khẩu");
    assert.equal(input().props.defaultValue, props.defaultValue);
    button().props.onClick();
    tree = elements(render(props));
    assert.equal(input().props.type, "password");
    assert.equal(button().props["aria-pressed"], false);
  });
}
