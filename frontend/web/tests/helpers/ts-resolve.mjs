// Node type stripping runs .ts files but does not resolve extensionless relative imports ("../../lib/api") or the
// "@stillgood/shared/api" alias the way the bundlers do. This hook mirrors just that, so the pure logic in the app can
// be imported by tests unchanged.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));

export async function resolve(specifier, context, next) {
  if (specifier === "@stillgood/shared/api") specifier = pathToFileURL(path.join(root, "packages/shared/api.ts")).href;
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !path.extname(specifier) && context.parentURL?.startsWith("file:")) {
    const base = fileURLToPath(new URL(specifier, context.parentURL));
    for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")])
      if (existsSync(candidate)) return next(pathToFileURL(candidate).href, context);
  }
  return next(specifier, context);
}
