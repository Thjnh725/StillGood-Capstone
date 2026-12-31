import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as React from "react";
import * as jsx from "react/jsx-runtime";
import * as icons from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSharedUi } from "./helpers/load-shared-ui.mjs";

function screen() {
  const rows = [
    { maKhieuNai: 5, maDonHang: 9576, tieuDe: "Sai sản phẩm", loaiKhieuNai: "WRONG_ITEM", trangThai: "CLOSED", ngayTao: "2026-11-10T08:00:00Z" },
    { maKhieuNai: 4, maDonHang: 69, tieuDe: "Hàng hỏng", loaiKhieuNai: "DAMAGED", trangThai: "AWAITING_SELLER", ngayTao: "2026-11-01T08:00:00Z" },
  ];
  const states = [], exports = {};
  let index = 0;
  const { PaginatedList } = loadSharedUi("paginated-list");
  const api = { num: value => Number(value) || 0, str: value => String(value ?? ""), raw: value => value || {}, list: value => value || [],
    label: { CLOSED: "Đã đóng", AWAITING_SELLER: "Chờ người bán phản hồi" }, formatApiDate: () => "10/11/2026" };
  const imports = {
    react: { ...React, useState(initial) {
      const key = index++;
      if (!(key in states)) states[key] = key === 0 ? rows : key === 3 ? false : initial;
      return [states[key], value => { states[key] = typeof value === "function" ? value(states[key]) : value; }];
    }, useRef: value => ({ current: value }), useMemo: callback => callback(), useEffect() {} },
    "react/jsx-runtime": jsx, "lucide-react": icons, "../../lib/api": api,
    "../../../../../packages/shared/paginated-list": { PaginatedList },
    "./complaint-detail": { ComplaintDetail: () => null },
    "./complaint-focus": {}, "./seller-requests.css": {},
    "./feedback-api": { complaintHint: row => row.trangThai === "AWAITING_SELLER" ? "Cần phản hồi" : "",
      complaintTypes: { WRONG_ITEM: "Giao sai sản phẩm", DAMAGED: "Sản phẩm hư hỏng" }, timeAgo: () => "7 ngày trước" },
  };
  const source = fs.readFileSync(new URL("../apps/seller/src/features/feedback/complaints-panel.tsx", import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require(name) { if (!(name in imports)) throw new Error(`Unexpected import ${name}`); return imports[name]; } });
  const render = () => { index = 0; return exports.ComplaintsPanel({ role: "Seller" }); };
  function nodes(tree) {
    if (Array.isArray(tree)) return tree.flatMap(nodes);
    if (!tree || typeof tree !== "object") return [];
    return [tree, ...nodes(tree.type === PaginatedList ? tree.props.children(tree.props.items) : tree.props?.children)];
  }
  return { render, nodes };
}

test("seller can search by order ID and retains the total across filters", () => {
  const h = screen();
  h.nodes(h.render()).find(node => node.props?.role === "tab" && node.props.children[0] === "Tất cả ").props.onClick();
  h.nodes(h.render()).find(node => node.type === "input").props.onChange({ target: { value: "9576" } });
  const html = renderToStaticMarkup(h.render());
  assert.match(html, /Sai sản phẩm/);
  assert.doesNotMatch(html, /Hàng hỏng/);
  assert.match(html, /Tổng yêu cầu/);
  assert.match(html, /<strong>2<\/strong>/);
});

test("seller status filter combines with the action-needed tab", () => {
  const h = screen();
  const filter = h.nodes(h.render()).find(node => node.props?.["aria-label"] === "Lọc trạng thái yêu cầu");
  filter.props.onChange({ target: { value: "CLOSED" } });
  assert.match(renderToStaticMarkup(h.render()), /Không tìm thấy yêu cầu phù hợp/);
  h.nodes(h.render()).find(node => node.props?.role === "tab" && node.props.children[0] === "Tất cả ").props.onClick();
  const html = renderToStaticMarkup(h.render());
  assert.match(html, /Sai sản phẩm/);
  assert.doesNotMatch(html, /Hàng hỏng/);
});
