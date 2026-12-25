import { describe, expect, it } from "vitest";
import { applySafeFixes } from "../core/apply-fixes";
import { checkCode } from "../core/compile";

describe("applySafeFixes", () => {
  it.each([
    ["a missing state", `{ save: { to: "savng" } }`, `{ save: { to: "saving" } }`],
    ["an undeclared event", `{ svae: { to: "saving" } }`, `{ save: { to: "saving" } }`],
    ["an XState key", `{ save: { target: "saving" } }`, `{ save: { to: "saving" } }`],
  ])("corrects %s", (_, transitions, expected) => {
    const { code, appliedCount } = fix(machineWith(transitions));

    expect(code).toBe(machineWith(expected));
    expect(appliedCount).toBe(1);
  });

  it("leaves hints alone", () => {
    const code = `const load = () => fetch("/api/todos");`;

    expect(fix(code)).toEqual({ code, appliedCount: 0 });
  });

  it("applies only one of two overlapping fixes", () => {
    const code = "send(send(1))";
    const span = { line: 1, column: 1 };
    const diagnostic = {
      code: "POLYPH406",
      severity: "error",
      file: "a.polyph.tsx",
      message: "",
      why: "",
      docRef: "",
    } as const;

    const fixed = applySafeFixes(code, [
      { ...diagnostic, span: { ...span, start: 0, end: 13 }, fix: { kind: "safe", description: "", replacement: "outer" } },
      { ...diagnostic, span: { ...span, start: 5, end: 12 }, fix: { kind: "safe", description: "", replacement: "inner" } },
    ]);

    expect(fixed).toEqual({ code: "send(inner)", appliedCount: 1 });
  });

  function machineWith(transitions: string): string {
    return `machine({ initial: "idle", ctx: {}, events: { save: null }, states: { idle: { on: ${transitions} }, saving: {} } });`;
  }

  function fix(code: string) {
    const { diagnostics } = checkCode(code, "/virtual/Fix.polyph.tsx");
    return applySafeFixes(code, diagnostics);
  }
});
