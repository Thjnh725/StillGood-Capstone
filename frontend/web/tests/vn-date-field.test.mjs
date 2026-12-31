import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSharedUi } from "./helpers/load-shared-ui.mjs";

const { VnDateField } = loadSharedUi("vn-date-field");
test("analytics date uses dd/mm/yyyy for display and ISO for filtering", () => {
  const html = renderToStaticMarkup(React.createElement(VnDateField, {
    value: "2026-11-16", min: "2026-11-10", label: "Đến ngày", onChange() {},
  }));
  assert.match(html, />16\/11\/2026<\/span>/);
  assert.match(html, /value="2026-11-16"/);
  assert.match(html, /min="2026-11-10"/);
  assert.match(html, /aria-label="Đến ngày \(dd\/mm\/yyyy\)"/);
});
test("the picker forwards the ISO date unchanged", () => {
  let selected;
  const tree = VnDateField({ value: "", label: "Từ ngày", onChange: value => { selected = value; } });
  const input = tree.props.children.find(child => child.type === "input");
  input.props.onChange({ target: { value: "2026-12-01" } });
  assert.equal(selected, "2026-12-01");
});
