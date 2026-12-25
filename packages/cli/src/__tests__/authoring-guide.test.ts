import * as path from "node:path";
import { checkCode, createAnalyzer } from "@polyph/compiler";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";
import { CONCEPT_EXAMPLES } from "../index";

const TSCONFIG = path.resolve(
  import.meta.dirname,
  "../../../core/tsconfig.app.json",
);

describe("digest examples", () => {
  const analyzer = createAnalyzer();

  it.each(CONCEPT_EXAMPLES.map(({ concept, code }) => [concept, code]))(
    "%s: passes polyph check",
    (_concept, code) => {
      const { diagnostics } = checkCode(code, exampleFile(), { analyzer });

      expect(diagnostics).toEqual([]);
    },
  );

  it.each(CONCEPT_EXAMPLES.map(({ concept, code }) => [concept, code]))(
    "%s: type-checks",
    (_concept, code) => {
      const { program, sourceFile } = analyzer.analyze(exampleFile(), code, TSCONFIG);

      const errors = program
        .getSemanticDiagnostics(sourceFile)
        .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, "\n"));

      expect(errors).toEqual([]);
    },
  );

  function exampleFile(): string {
    return path.join(import.meta.dirname, "Example.polyph.tsx");
  }
});
