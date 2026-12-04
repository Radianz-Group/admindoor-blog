import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    // Components import the package by name (`admindoor-blog/next`, …) so the
    // build keeps them external. Point every entry at src, or tests would run
    // whatever stale build is in dist/.
    alias: [
      { find: /^admindoor-blog$/, replacement: src("index.ts") },
      { find: /^admindoor-blog\/constants$/, replacement: src("constants/index.ts") },
      {
        find: /^admindoor-blog\/adapters\/admindoor$/,
        replacement: src("adapters/admindoor/index.ts"),
      },
      { find: /^admindoor-blog\/seo$/, replacement: src("seo/index.ts") },
      { find: /^admindoor-blog\/components$/, replacement: src("components/index.ts") },
      {
        find: /^admindoor-blog\/next\/redirects$/,
        replacement: src("next/redirects.ts"),
      },
      { find: /^admindoor-blog\/next$/, replacement: src("next/index.ts") },
    ],
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
  },
});
