import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

test("end-date calendar can return from December to November and choose November 11", () => {
  const exports = {}, state = [], refs = [];
  let stateIndex = 0, refIndex = 0, chosen;
  const jsx = (type, props) => ({ type, props });
  const source = fs.readFileSync(new URL("../apps/seller/src/features/seller/promotion-date-time-picker.tsx", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(compiled, { exports, require(name) {
    if (name === "react") return {
      useState(initial) {
        const i = stateIndex++;
        if (!(i in state)) state[i] = i === 0 ? true : typeof initial === "function" ? initial() : initial;
        return [state[i], next => { state[i] = typeof next === "function" ? next(state[i]) : next; }];
      },
      useRef(value) { const i = refIndex++; return refs[i] ??= { current: value }; },
      useId: () => "calendar", useEffect() {},
    };
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
    return {};
  } });
  function render() {
    stateIndex = 0; refIndex = 0;
    return exports.PromotionDateTimePicker({ kind: "date", value: "01/12/2026", min: "09/11/2026", label: "End", onChange: value => { chosen = value; } });
  }
  function find(node, label) {
    if (!node || typeof node !== "object") return undefined;
    if (node.props?.["aria-label"] === label) return node;
    for (const child of [node.props?.children].flat(Infinity)) {
      const found = find(child, label);
      if (found) return found;
    }
  }
  let tree = render();
  const previous = find(tree, "Tháng trước");
  assert.equal(previous.props.disabled, false);
  previous.props.onClick();
  tree = render();
  const day = find(tree, "11/11/2026");
  assert.ok(day);
  assert.equal(day.props.disabled, false);
  assert.equal(find(tree, "08/11/2026").props.disabled, true);
  day.props.onClick();
  assert.equal(chosen, "11/11/2026");
});
