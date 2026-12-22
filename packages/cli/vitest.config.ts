import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    conditions: ["browser", "development"],
  },
  test: {
    name: "@polyph/cli",
    environment: "happy-dom",
  },
});
