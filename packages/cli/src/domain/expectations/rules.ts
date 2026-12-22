import type { AppSnapshot, ExampleExpect } from "polyph";
import type { FailingExpectation } from "../types";
import { flattenA11yTree, matchesA11yNode } from "./a11y-tree";

export interface ExpectationRule {
  evaluate(expectObj: ExampleExpect, snap: AppSnapshot): FailingExpectation | null;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => deepEqual(item, b[i]));
  }
  if (Array.isArray(a) || Array.isArray(b)) return false;
  if (typeof a === "object" && typeof b === "object") {
    const aObj = a as Record<string, unknown>;
    const bObj = b as Record<string, unknown>;
    const keysA = Object.keys(aObj);
    const keysB = Object.keys(bObj);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(
      (k) =>
        Object.prototype.hasOwnProperty.call(bObj, k) &&
        deepEqual(aObj[k], bObj[k]),
    );
  }
  return false;
}

function matchPartial(actual: unknown, expected: unknown): boolean {
  if (expected === null || typeof expected !== "object" || Array.isArray(expected)) {
    return deepEqual(actual, expected);
  }
  if (actual === null || typeof actual !== "object" || Array.isArray(actual)) {
    return false;
  }
  const actualObj = actual as Record<string, unknown>;
  const expectedObj = expected as Record<string, unknown>;
  for (const [key, val] of Object.entries(expectedObj)) {
    if (!Object.prototype.hasOwnProperty.call(actualObj, key)) {
      return false;
    }
    if (!matchPartial(actualObj[key], val)) {
      return false;
    }
  }
  return true;
}

export class StateExpectationRule implements ExpectationRule {
  evaluate(expectObj: ExampleExpect, snap: AppSnapshot): FailingExpectation | null {
    if (!("state" in expectObj) || expectObj.state === undefined) return null;
    if (snap.state === expectObj.state) return null;
    return {
      kind: "state",
      message: `Expected state "${String(expectObj.state)}", but got "${String(snap.state)}".`,
      expected: expectObj.state,
      actual: snap.state,
    };
  }
}

export class ContextExpectationRule implements ExpectationRule {
  evaluate(expectObj: ExampleExpect, snap: AppSnapshot): FailingExpectation | null {
    if (!("ctx" in expectObj) || expectObj.ctx === undefined) return null;
    if (matchPartial(snap.ctx, expectObj.ctx)) return null;
    return {
      kind: "ctx",
      message: `Expected ctx to match ${JSON.stringify(expectObj.ctx)}, but got ${JSON.stringify(snap.ctx)}.`,
      expected: expectObj.ctx,
      actual: snap.ctx,
    };
  }
}

export class EmittedExpectationRule implements ExpectationRule {
  evaluate(expectObj: ExampleExpect, snap: AppSnapshot): FailingExpectation | null {
    if (!("emitted" in expectObj) || expectObj.emitted === undefined) return null;
    const actualEmitted = snap.components[0]?.emitted ?? [];
    for (const exp of expectObj.emitted) {
      const matched = actualEmitted.some(
        (rec) =>
          rec.event === exp.event &&
          (exp.payload === undefined || deepEqual(rec.payload, exp.payload)),
      );
      if (!matched) {
        return {
          kind: "emitted",
          message: `Expected emitted event "${exp.event}"${
            exp.payload !== undefined
              ? ` with payload ${JSON.stringify(exp.payload)}`
              : ""
          }, but it was not emitted.`,
          expected: expectObj.emitted,
          actual: actualEmitted,
        };
      }
    }
    return null;
  }
}

export class A11yExpectationRule implements ExpectationRule {
  evaluate(expectObj: ExampleExpect, snap: AppSnapshot): FailingExpectation | null {
    if (!("a11y" in expectObj) || expectObj.a11y === undefined) return null;
    const flatNodes = flattenA11yTree(snap.a11y);
    for (const query of expectObj.a11y) {
      const matches = flatNodes.filter((n) => matchesA11yNode(n, query));
      if (query.count !== undefined) {
        if (matches.length !== query.count) {
          return {
            kind: "a11y",
            message: `Expected ${query.count} a11y node(s) matching ${JSON.stringify(query)}, but found ${matches.length}.`,
            expected: query,
            actual: snap.a11y,
          };
        }
      } else if (query.exists === false) {
        if (matches.length > 0) {
          return {
            kind: "a11y",
            message: `Expected no a11y node matching ${JSON.stringify(query)}, but found ${matches.length}.`,
            expected: query,
            actual: matches,
          };
        }
      } else if (matches.length === 0) {
        return {
          kind: "a11y",
          message: `Expected at least one a11y node matching ${JSON.stringify(query)}, but none found.`,
          expected: query,
          actual: snap.a11y,
        };
      }
    }
    return null;
  }
}
