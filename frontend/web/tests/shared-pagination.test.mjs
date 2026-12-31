import assert from "node:assert/strict";
import test from "node:test";
import { paginate } from "../packages/shared/pagination-state.ts";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSharedUi } from "./helpers/load-shared-ui.mjs";

test("every filtered result is reachable once across pages", () => {
  const rows = Array.from({ length: 137 }, (_, id) => ({ id, active: id % 3 !== 0 }));
  const filtered = rows.filter(row => row.active).reverse();
  for (const size of [10, 20, 50]) {
    const all = [];
    for (let page = 1; page <= Math.ceil(filtered.length / size); page++) {
      all.push(...paginate(filtered, page, size).items);
    }
    assert.deepEqual(all, filtered);
    assert.equal(new Set(all.map(row => row.id)).size, filtered.length);
  }
});

test("removing the last row on a page clamps to a populated page", () => {
  const rows = Array.from({ length: 21 }, (_, id) => id);
  assert.deepEqual(paginate(rows, 3, 10).items, [20]);
  const afterDelete = paginate(rows.slice(0, -1), 3, 10);
  assert.equal(afterDelete.page, 2);
  assert.equal(afterDelete.items.length, 10);
  assert.equal(paginate([], 9, 10).page, 1);
});

test("invalid page parameters are safe and pagination does not mutate totals", () => {
  const rows = Object.freeze([10, 20, 30]);
  assert.deepEqual(paginate(rows, NaN, NaN).items, rows);
  assert.equal(paginate(rows, -3, 1).page, 1);
  assert.equal(paginate(rows, 999, 1).page, 3);
  assert.equal(rows.reduce((sum, value) => sum + value, 0), 60);
});

test("list navigation resets after filtering and size changes without stale empty pages", () => {
  let state;
  const { PaginatedList } = loadSharedUi("paginated-list", {
    ...React, useState(initial) { state ??= initial; return [state, next => { state = next; }]; },
  });
  const rows = Array.from({ length: 35 }, (_, id) => ({ id }));
  const render = items => PaginatedList({ items, children: page => page.map(row => row.id) });
  let tree = render(rows);
  let control = tree.props.children[1];
  control.props.onPageChange(3);
  tree = render([...rows]);
  assert.equal(tree.props.children[0][0], 20);
  tree = render(rows.map(row => ({ ...row, status: "updated by polling" })));
  assert.equal(tree.props.children[1].props.currentPage, 3);
  tree = render(rows.filter(row => row.id < 12));
  assert.equal(tree.props.children[0][0], 0);
  assert.equal(tree.props.children[1].props.currentPage, 1);
  tree.props.children[1].props.onPageSizeChange(20);
  tree = render(rows);
  assert.equal(tree.props.children[0].length, 20);
  assert.equal(tree.props.children[1].props.currentPage, 1);
});

test("shared controls bound page numbers and render accessible table/list footers", () => {
  const { Pagination, getPageNumbers } = loadSharedUi("pagination");
  assert.ok(getPageNumbers(500, 1000).length <= 7);
  const html = renderToStaticMarkup(React.createElement(Pagination, {
    currentPage: 1, totalItems: 35, pageSize: 10, onPageChange() {},
  }));
  assert.match(html, /aria-current="page"/);
  assert.match(html, /aria-label="Trang trước"[^>]*disabled|disabled=""[^>]*aria-label="Trang trước"/);
  const { PaginatedList } = loadSharedUi("paginated-list");
  const table = renderToStaticMarkup(React.createElement("table", null,
    React.createElement("tbody", null, React.createElement(PaginatedList, {
      items: [1], table: true, children: items => items.map(id => React.createElement("tr", { key: id }, React.createElement("td", null, id))),
    }))));
  assert.match(table, /<tr class="sg-pagination-row"><td colSpan="100"><nav/);
  const list = renderToStaticMarkup(React.createElement("ul", null,
    React.createElement(PaginatedList, { items: [1], list: true,
      children: items => items.map(id => React.createElement("li", { key: id }, id)) })));
  assert.match(list, /<li style="[^"]*"><nav/);
});
