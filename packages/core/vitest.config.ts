import { defineConfig } from "vitest/config";
import { transformAsync } from "@babel/core";
// @ts-expect-error no type declarations for babel-plugin-jsx-dom-expressions
import jsxDomExpressions from "babel-plugin-jsx-dom-expressions";
import presetTypeScript from "@babel/preset-typescript";

function polyphJsxTestPlugin() {
  return {
    name: "polyph-jsx-test",
    enforce: "pre" as const,
    async transform(code: string, id: string) {
      if (!id.endsWith(".tsx")) {
        return null;
      }
      const result = await transformAsync(code, {
        filename: id,
        presets: [[presetTypeScript, { isTSX: true, allExtensions: true }]],
        plugins: [
          [
            jsxDomExpressions,
            {
              moduleName: "solid-js/web",
              generate: "dom",
            },
          ],
        ],
        sourceMaps: true,
      });
      if (!result || !result.code) {
        return null;
      }
      return {
        code: result.code,
        map: result.map,
      };
    },
  };
}

export default defineConfig({
  plugins: [polyphJsxTestPlugin()],
  resolve: {
    conditions: ["browser", "development"],
  },
  test: {
    name: "@polyph/core",
    environment: "happy-dom",
  },
});
