import {
  coerceBooleanString,
  coerceNumberString,
} from "../coercion/string-coercion";
import type { StandardSchemaV1 } from "../standard-schema/spec";
import {
  checkNumber,
  checkString,
  type NumberConstraints,
  type StringConstraints,
} from "./constraints";
import {
  createSchema,
  type IntAst,
  type LiteralValue,
  type NumberAst,
  type StringAst,
  type TSchema,
} from "./core";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * @example
 * t.string({ min: 1, max: 80 })
 * t.string({ pattern: /^[a-z-]+$/, message: "Use lowercase letters and dashes" })
 */
export function string(
  constraints: StringConstraints = {},
): TSchema<string, string, StringAst> {
  return createStringSchema(constraints, {
    kind: "string",
    ...range(constraints),
    ...(constraints.pattern ? { pattern: constraints.pattern.source } : {}),
  });
}

/** A string that looks like an email address. */
export function email(
  constraints: Pick<StringConstraints, "message"> = {},
): TSchema<string, string, StringAst> {
  const message = constraints.message ?? "Enter a valid email address";
  return createStringSchema(
    { pattern: EMAIL_PATTERN, message },
    { kind: "string", format: "email" },
  );
}

function createStringSchema(
  constraints: StringConstraints,
  ast: StringAst,
): TSchema<string, string, StringAst> {
  return createSchema(ast, (value) =>
    typeof value === "string"
      ? withIssues(value, checkString(value, constraints))
      : { issues: [{ message: "Expected string" }] },
  );
}

/** @example t.number({ min: 0, max: 100 }) */
export function number(
  constraints: NumberConstraints = {},
): TSchema<number, number, NumberAst> {
  return createSchema(
    { kind: "number", ...range(constraints) },
    (value) =>
      typeof value === "number" && Number.isFinite(value)
        ? withIssues(value, checkNumber(value, constraints))
        : { issues: [{ message: "Expected finite number" }] },
    { coerceString: coerceNumberString },
  );
}

export function int(
  constraints: NumberConstraints = {},
): TSchema<number, number, IntAst> {
  return createSchema(
    { kind: "int", ...range(constraints) },
    (value) =>
      typeof value === "number" && Number.isInteger(value)
        ? withIssues(value, checkNumber(value, constraints))
        : { issues: [{ message: "Expected integer" }] },
    { coerceString: coerceNumberString },
  );
}

/** @example t.enum(["low", "high"]) */
export function enumOf<const Values extends readonly [string, ...string[]]>(
  values: Values,
): TSchema<
  Values[number],
  Values[number],
  { readonly kind: "enum"; readonly values: Values }
> {
  return createSchema({ kind: "enum", values }, (value) =>
    values.includes(value as string)
      ? { value: value as Values[number] }
      : { issues: [{ message: `Expected one of: ${values.join(", ")}` }] },
  );
}

/** Exactly one value, such as the `type` that tells union members apart. */
export function literal<const Value extends LiteralValue>(
  expected: Value,
): TSchema<Value, Value, { readonly kind: "literal"; readonly value: Value }> {
  const coerceString =
    typeof expected === "number"
      ? coerceNumberString
      : typeof expected === "boolean"
        ? coerceBooleanString
        : undefined;
  return createSchema(
    { kind: "literal", value: expected },
    (value) =>
      value === expected
        ? { value: expected }
        : { issues: [{ message: `Expected ${JSON.stringify(expected)}` }] },
    { coerceString },
  );
}

export function boolean(): TSchema<
  boolean,
  boolean,
  { readonly kind: "boolean" }
> {
  return createSchema(
    { kind: "boolean" },
    (value) =>
      typeof value === "boolean"
        ? { value }
        : { issues: [{ message: "Expected boolean" }] },
    { coerceString: coerceBooleanString },
  );
}

export function date(): TSchema<Date, Date, { readonly kind: "date" }> {
  return createSchema({ kind: "date" }, (value) =>
    value instanceof Date && !Number.isNaN(value.getTime())
      ? { value }
      : { issues: [{ message: "Expected valid Date" }] },
  );
}

function withIssues<Value>(
  value: Value,
  issues: ReadonlyArray<StandardSchemaV1.Issue>,
): StandardSchemaV1.Result<Value> {
  return issues.length > 0 ? { issues } : { value };
}

function range({ min, max }: { readonly min?: number; readonly max?: number }) {
  return {
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
  };
}
