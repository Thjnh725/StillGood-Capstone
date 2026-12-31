import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const source = fs.readFileSync(new URL("../lib/shipping-area.ts", import.meta.url), "utf8");
const provinces = JSON.parse(fs.readFileSync(new URL("../lib/shipping-provinces.json", import.meta.url), "utf8"));
const exports = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { exports, require: () => ({ default: provinces }) });

test("express requires a recognized matching province and accepts aliases", () => {
  assert.equal(exports.canExpress("12 Nguyen Trai, TP. Hồ Chí Minh", "1 Le Loi, TP.HCM"), true);
  assert.equal(exports.canExpress("Hà Nội", "HA NOI, Việt Nam"), true);
  assert.equal(exports.canExpress("Hà Nội", "TP.HCM"), false);
  assert.equal(exports.canExpress("Bình Dương", "TP.HCM"), false);
  assert.equal(exports.canExpress("12 Nguyen Trai", "12 Nguyen Trai"), false);
  assert.equal(exports.canExpress("", "TP.HCM"), false);
});
