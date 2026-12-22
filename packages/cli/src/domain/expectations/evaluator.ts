import type { AppSnapshot, ExampleExpect } from "polyph";
import type { FailingExpectation } from "../types";
import {
  A11yExpectationRule,
  ContextExpectationRule,
  EmittedExpectationRule,
  StateExpectationRule,
  type ExpectationRule,
} from "./rules";

const ALLOWED_EXPECT_KEYS = new Set(["state", "ctx", "emitted", "a11y"]);

export class ExpectationEvaluator {
  constructor(
    private readonly rules: ReadonlyArray<ExpectationRule> = [
      new StateExpectationRule(),
      new ContextExpectationRule(),
      new EmittedExpectationRule(),
      new A11yExpectationRule(),
    ],
  ) {}

  validateVocabulary(expectObj: unknown): FailingExpectation | null {
    if (!expectObj || typeof expectObj !== "object" || Array.isArray(expectObj)) {
      return {
        kind: "expect-vocabulary",
        message:
          'Example "expect" must be an object with keys from { state, ctx, emitted, a11y }.',
        expected: ["state", "ctx", "emitted", "a11y"],
        actual: expectObj,
      };
    }

    for (const key of Object.keys(expectObj)) {
      if (!ALLOWED_EXPECT_KEYS.has(key)) {
        return {
          kind: "expect-vocabulary",
          message: `Unknown expect key "${key}". Allowed keys: state, ctx, emitted, a11y.`,
          expected: ["state", "ctx", "emitted", "a11y"],
          actual: key,
        };
      }
    }
    return null;
  }

  evaluate(expectObj: ExampleExpect, snap: AppSnapshot): FailingExpectation | null {
    const vocabError = this.validateVocabulary(expectObj);
    if (vocabError) return vocabError;

    for (const rule of this.rules) {
      const failure = rule.evaluate(expectObj, snap);
      if (failure) return failure;
    }
    return null;
  }
}

const defaultEvaluator = new ExpectationEvaluator();

export function validateExpectVocabulary(
  expectObj: unknown,
): FailingExpectation | null {
  return defaultEvaluator.validateVocabulary(expectObj);
}

export function evaluateExpectations(
  expectObj: ExampleExpect,
  snap: AppSnapshot,
): FailingExpectation | null {
  return defaultEvaluator.evaluate(expectObj, snap);
}
