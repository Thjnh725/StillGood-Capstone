import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["components/ui/photo.tsx", "components/layout/site-header.tsx"],
    rules: {
      // Shared by Worker and static builds; API-owned image URLs use a visible fallback.
      "@next/next/no-img-element": "off",
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "dist/**",
    "dist-static/**",
    ".vinext/**",
    ".wrangler/**",
    "next-env.d.ts",
    "lint-report.json",
    // Independent apps/packages in this workspace; each gets its own lint setup.
    "apps/**",
    "packages/**",
  ]),
]);
