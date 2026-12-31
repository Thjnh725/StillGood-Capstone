import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as React from "react";
import * as jsx from "react/jsx-runtime";
import * as icons from "lucide-react";

// Transpile the actual shared components for Node, ignoring only stylesheet imports.
export function loadSharedUi(name, react = React) {
  const cache = new Map();
  function load(url) {
    if (cache.has(url.href)) return cache.get(url.href);
    if (url.pathname.endsWith(".css")) return {};
    const source = fs.readFileSync(url, "utf8");
    const exports = {};
    cache.set(url.href, exports);
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(compiled, { exports, require(specifier) {
      if (specifier === "react") return react;
      if (specifier === "react/jsx-runtime") return jsx;
      if (specifier === "lucide-react") return icons;
      const resolved = new URL(specifier, url);
      if (!/\.(css|tsx|ts)$/.test(resolved.pathname)) {
        resolved.pathname += fs.existsSync(new URL(resolved.href + ".tsx")) ? ".tsx" : ".ts";
      }
      return load(resolved);
    } });
    return exports;
  }
  return load(new URL(`../../packages/shared/${name}.tsx`, import.meta.url));
}
