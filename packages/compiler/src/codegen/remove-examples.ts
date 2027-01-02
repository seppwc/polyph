import type { PluginObj } from "@babel/core";
import { findDefinitionProperty } from "./component-call";

/**
 * Removes `examples` from components. Only `polyph test` reads them, so a
 * production build does not need their data, nor the imports only they use.
 */
export function removeExamplesPlugin(): PluginObj {
  return {
    name: "polyph-remove-examples",
    visitor: {
      Program(program) {
        let removed = false;
        program.traverse({
          CallExpression(call) {
            const examples = findDefinitionProperty(call, "examples");
            if (!examples) return;
            examples.remove();
            removed = true;
          },
        });
        // The TypeScript preset then drops imports that are no longer used.
        if (removed) program.scope.crawl();
      },
    },
  };
}
