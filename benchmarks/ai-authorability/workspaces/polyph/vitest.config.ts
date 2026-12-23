import { createRequire } from "node:module";
import * as path from "node:path";
import { defineConfig } from "vitest/config";
import { polyph } from "@polyph/compiler/vite";

const req = createRequire(import.meta.url);
const polyphDir = path.dirname(req.resolve("polyph"));
const polyphEntry = path.join(polyphDir, "index.mjs");
const solidEntry = path.join(
  path.dirname(req.resolve("solid-js")),
  "dev.js",
);
const solidWebEntry = path.join(
  path.dirname(req.resolve("solid-js/web")),
  "dev.js",
);
const solidStoreEntry = path.join(
  path.dirname(req.resolve("solid-js/store")),
  "dev.js",
);

export default defineConfig({
  plugins: [
    polyph({
      failOnError: false,
      include: (id) =>
        id.endsWith(".polyph.tsx") || id.endsWith("polyph.eval.test.tsx"),
    }),
  ],
  resolve: {
    conditions: ["browser", "development"],
    alias: {
      "polyph/dom": path.join(polyphDir, "dom.mjs"),
      polyph: polyphEntry,
      "solid-js/web": solidWebEntry,
      "solid-js/store": solidStoreEntry,
      "solid-js": solidEntry,
    },
  },
  test: {
    environment: "happy-dom",
    globals: false,
    server: {
      deps: {
        inline: [/polyph/, /solid-js/],
      },
    },
  },
});
