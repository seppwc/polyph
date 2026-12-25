import {
  adaptStandardSchema,
  type EventPayloadSchema,
  type SchemaAst,
} from "polyph";

const SAMPLE_STRINGS = ["", "a", "test", "hello"] as const;
const SAMPLE_NUMBERS = [0, 1, -1, 42] as const;
const SAMPLE_INTS = [0, 1, -1, 7] as const;
const MAX_GENERATE_ATTEMPTS = 20;
const DEFAULT_RANGE_SIZE = 100;

export type GeneratedPayload =
  | { readonly ok: true; readonly payload: unknown }
  | { readonly ok: false };

/**
 * Generates a payload the event would accept. A schema it cannot satisfy, such
 * as an unusual `pattern`, yields `ok: false`.
 */
export function generatePayloadFromSchema(
  schema: EventPayloadSchema | undefined,
  rand: () => number,
): GeneratedPayload {
  if (!schema) return { ok: true, payload: undefined };
  const ast = (schema as { readonly ast?: SchemaAst }).ast;
  if (!ast) return { ok: true, payload: undefined };
  const { safeParse } = adaptStandardSchema(schema);
  for (let attempt = 0; attempt < MAX_GENERATE_ATTEMPTS; attempt += 1) {
    const payload = generateFromAst(ast, rand);
    if (safeParse(payload).success) return { ok: true, payload };
  }
  return { ok: false };
}

function pick<Item>(items: ReadonlyArray<Item>, rand: () => number): Item {
  return items[Math.floor(rand() * items.length)]!;
}

function generateFromAst(ast: SchemaAst, rand: () => number): unknown {
  switch (ast.kind) {
    case "string":
      return generateString(ast, rand);
    case "number": {
      if (ast.min !== undefined || ast.max !== undefined) {
        const [low, high] = getRange(ast);
        return low + rand() * (high - low);
      }
      const idx = Math.floor(rand() * (SAMPLE_NUMBERS.length + 1));
      return idx < SAMPLE_NUMBERS.length
        ? SAMPLE_NUMBERS[idx]
        : Math.round(rand() * 1000) / 10;
    }
    case "int": {
      if (ast.min !== undefined || ast.max !== undefined) {
        const [low, high] = getRange(ast);
        return Math.ceil(low) + Math.floor(rand() * (high - low + 1));
      }
      const idx = Math.floor(rand() * (SAMPLE_INTS.length + 1));
      return idx < SAMPLE_INTS.length
        ? SAMPLE_INTS[idx]
        : Math.floor(rand() * 100);
    }
    case "boolean":
      return rand() < 0.5;
    case "date":
      return new Date(1_700_000_000_000 + Math.floor(rand() * 100_000_000));
    case "enum":
      return pick(ast.values, rand);
    case "literal":
      return ast.value;
    case "array": {
      const minLength = ast.min ?? 0;
      const maxLength = Math.min(ast.max ?? Infinity, minLength + 2);
      const length =
        minLength + Math.floor(rand() * (maxLength - minLength + 1));
      return Array.from({ length }, () => generateFromAst(ast.element, rand));
    }
    case "record":
      return Object.fromEntries(
        ["a", "b"]
          .slice(0, Math.floor(rand() * 3))
          .map((key) => [key, generateFromAst(ast.value, rand)]),
      );
    case "object": {
      const result: Record<string, unknown> = {};
      for (const [key, fieldAst] of Object.entries(ast.shape)) {
        result[key] = generateFromAst(fieldAst, rand);
      }
      return result;
    }
    case "union":
      return generateFromAst(pick(ast.options, rand), rand);
    case "nullable":
      return rand() < 0.25 ? null : generateFromAst(ast.inner, rand);
    case "optional":
    case "default":
      return rand() < 0.25 ? undefined : generateFromAst(ast.inner, rand);
    case "event":
      return ast.payload ? generateFromAst(ast.payload, rand) : undefined;
  }
}

function generateString(
  { min = 0, max = Infinity, format }: Extract<SchemaAst, { kind: "string" }>,
  rand: () => number,
): string {
  if (format === "email") return `user${Math.floor(rand() * 100)}@example.com`;
  const idx = Math.floor(rand() * (SAMPLE_STRINGS.length + 1));
  const sample = SAMPLE_STRINGS[idx] ?? `fuzz-${Math.floor(rand() * 100)}`;
  return sample.padEnd(min, "x").slice(0, max);
}

function getRange({
  min,
  max,
}: {
  readonly min?: number;
  readonly max?: number;
}): readonly [number, number] {
  const low = min ?? max! - DEFAULT_RANGE_SIZE;
  return [low, max ?? low + DEFAULT_RANGE_SIZE];
}
