import { createRequire } from "node:module";
import * as path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const req = createRequire(import.meta.url);

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      react: path.dirname(req.resolve("react/package.json")),
      "react-dom": path.dirname(req.resolve("react-dom/package.json")),
      "@tanstack/react-query": path.dirname(
        req.resolve("@tanstack/react-query/package.json"),
      ),
      "@testing-library/react": path.dirname(
        req.resolve("@testing-library/react/package.json"),
      ),
    },
  },
  test: {
    environment: "happy-dom",
    globals: false,
  },
});
