import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { strictDiagnosticRules } from "../analysis/diagnostics";
import { checkCode } from "../core/compile";
import {
  DIAGNOSTIC_CATALOG,
  explainDiagnostic,
  formatDiagnosticExplanation,
} from "../core/diagnostic-catalog";

const DOCS_PAGE = "../../../../apps/docs/pages/docs/diagnostics.mdx";

describe("diagnostic catalog", () => {
  it.each(strictDiagnosticRules.map(({ id }) => id))("explains %s", (code) => {
    expect(explainDiagnostic(code)?.code).toBe(code);
  });

  it.each(DIAGNOSTIC_CATALOG.flatMap(({ code, bad }) => (bad ? [[code, bad]] : [])))(
    "reports %s for its bad example",
    (code, bad) => {
      expect(reportedCodes(bad!)).toContain(code);
    },
  );

  it.each(DIAGNOSTIC_CATALOG.flatMap(({ code, good }) => (good ? [[code, good]] : [])))(
    "accepts the good example of %s",
    (code, good) => {
      expect(reportedCodes(good!)).not.toContain(code);
      expect(reportedCodes(good!, { strict: false })).toEqual([]);
    },
  );

  it("finds codes regardless of case", () => {
    expect(explainDiagnostic("polyph406")?.title).toBe("send called while rendering");
  });

  it("matches the docs page", async () => {
    const reference = DIAGNOSTIC_CATALOG.map(formatDiagnosticExplanation).join("\n\n");

    await expect(`${DOCS_INTRO}\n\n${reference}\n`).toMatchFileSnapshot(DOCS_PAGE);
  });

  const DOCS_INTRO = `---
title: Diagnostics
description: What each POLYPH code means, with code that reports it and code that does not.
---

{/* Generated from packages/compiler/src/core/diagnostic-catalog.ts by its test. */}

# Diagnostics

\`polyph check\` reports these codes, and \`polyph explain POLYPH406\` _(Unreleased)_ prints one of them in the terminal.

A fix marked \`safe\` can be applied as it is, which is what \`polyph check --fix\` _(Unreleased)_ does. A \`hint\` shows the shape of the change and needs editing.`;

  function reportedCodes(code: string, options = { strict: true }): string[] {
    const { diagnostics } = checkCode(code, path.join(import.meta.dirname, "Example.polyph.tsx"), options);
    return diagnostics.map((diagnostic) => diagnostic.code);
  }
});
