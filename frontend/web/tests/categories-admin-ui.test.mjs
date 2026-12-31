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

function harness(canManage) {
  const calls = [],
    effects = [],
    state = [];
  let index = 0;
  const fixture = [
    {
      maDanhMuc: 1,
      tenDanhMuc: "Bánh ngọt",
      moTa: "Bánh tươi",
      trangThai: true,
    },
    { maDanhMuc: 2, tenDanhMuc: "Đồ khô", moTa: "", trangThai: false },
    { maDanhMuc: 3, tenDanhMuc: "Bánh riêng", moTa: "", trangThai: true, maCuaHang: 7, tenCuaHang: "Tiệm Mây" },
  ];
  const { PaginatedList } = loadSharedUi("paginated-list");
  const imports = {
    react: {
      ...React,
      useState(initial) {
        const key = index++;
        if (!(key in state)) state[key] = initial;
        return [
          state[key],
          (value) => {
            state[key] =
              typeof value === "function" ? value(state[key]) : value;
          },
        ];
      },
      useEffect: (effect) => effects.push(effect),
    },
    "react/jsx-runtime": jsx,
    "lucide-react": icons,
    "@stillgood/shared/api": {
      list: (value) => value,
      num: (value) => Number(value) || 0,
      str: (value) => String(value ?? ""),
      request: async (url) => {
        calls.push(["GET", url]);
        return fixture;
      },
      send: async (...args) => {
        calls.push(args);
      },
    },
    "../../../../packages/shared/paginated-list": { PaginatedList },
    "../components/validated-form": {
      ValidatedForm: (props) => React.createElement("form", props),
    },
    "./review-ui": {
      EmptyState: ({ title }) => React.createElement("p", null, title),
      LoadingState: () => null,
    },
    "./categories-admin.css": {},
  };
  const exports = {};
  const source = fs.readFileSync(
    new URL("../apps/admin/src/features/categories-admin.tsx", import.meta.url),
    "utf8",
  );
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    {
      exports,
      require: (name) => {
        if (!(name in imports)) throw new Error(`Unexpected import ${name}`);
        return imports[name];
      },
      FormData: class {
        constructor(form) {
          this.fields = form.fields;
        }
        get(key) {
          return this.fields[key] ?? null;
        }
      },
    },
  );
  const render = () => {
    index = 0;
    return exports.CategoriesAdmin({ canManage });
  };
  function nodes(tree) {
    if (!tree || typeof tree !== "object") return [];
    if (Array.isArray(tree)) return tree.flatMap(nodes);
    const children =
      tree.type === PaginatedList
        ? tree.props.children(tree.props.items)
        : tree.props?.children;
    return [tree, ...nodes(children)];
  }
  return {
    calls,
    effects,
    render,
    nodes,
    async load() {
      render();
      effects.shift()();
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

test("staff sees active and inactive global categories without mutation controls", async () => {
  const h = harness(false);
  await h.load();
  const html = renderToStaticMarkup(h.render());
  assert.match(html, /Bánh ngọt/);
  assert.match(html, /Đồ khô/);
  assert.match(html, /Ngừng sử dụng/);
  assert.doesNotMatch(html, /Thêm danh mục|aria-label="Sửa/);
  assert.deepEqual(h.calls[0], ["GET", "/api/categories?includeInactive=true&includeStoreCategories=true"]);
});

test("admin creates a trimmed global category through the existing API", async () => {
  const h = harness(true);
  await h.load();
  h.nodes(h.render())
    .find(
      (node) =>
        node.type === "button" &&
        node.props.children?.includes?.(" Thêm danh mục"),
    )
    .props.onClick();
  const form = h
    .nodes(h.render())
    .find((node) => typeof node.type === "function" && node.props.onSubmit);
  await form.props.onSubmit({
    preventDefault() {},
    currentTarget: {
      fields: { tenDanhMuc: "  Rau củ  ", moTa: "  Rau tươi  " },
    },
  });
  assert.equal(h.calls[1][0], "/api/categories");
  assert.equal(h.calls[1][1], "POST");
  assert.equal(h.calls[1][2].tenDanhMuc, "Rau củ");
  assert.equal(h.calls[1][2].moTa, "Rau tươi");
  assert.equal(h.calls[1][2].maCuaHang, undefined);
});

test("admin must confirm disabling a category and can re-enable it", async () => {
  const h = harness(true);
  await h.load();
  h.nodes(h.render())
    .find((node) => node.props?.["aria-label"] === "Ngừng sử dụng Bánh ngọt")
    .props.onClick();
  assert.equal(h.calls.length, 1);
  await h
    .nodes(h.render())
    .find(
      (node) => node.type === "button" && node.props.children === "Xác nhận",
    )
    .props.onClick();
  assert.equal(h.calls[1][0], "/api/categories/1");
  assert.equal(h.calls[1][2].trangThai, false);
  h.nodes(h.render())
    .find((node) => node.props?.["aria-label"] === "Bật lại Đồ khô")
    .props.onClick();
  await h
    .nodes(h.render())
    .find(
      (node) => node.type === "button" && node.props.children === "Xác nhận",
    )
    .props.onClick();
  assert.equal(h.calls[2][0], "/api/categories/2");
  assert.equal(h.calls[2][2].trangThai, true);
});

test("admin distinguishes store ownership and filters private categories", async () => {
  const h = harness(true); await h.load();
  let tree = h.render();
  assert.match(renderToStaticMarkup(tree), /Tiệm Mây/);
  assert.match(renderToStaticMarkup(tree), /Danh mục riêng/);
  const scope = h.nodes(tree).find(node => node.type === "select" && Array.isArray(node.props.children) && node.props.children.some(option => option?.props?.value === "store"));
  scope.props.onChange({ target: { value: "store" } });
  tree = h.render();
  const html = renderToStaticMarkup(tree);
  assert.match(html, /<b>Bánh riêng<\/b>/);
  assert.doesNotMatch(html, /<b>Bánh ngọt<\/b>|<b>Đồ khô<\/b>/);
});
