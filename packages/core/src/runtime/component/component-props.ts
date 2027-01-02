import { createMemo, getOwner, runWithOwner, type Accessor } from "solid-js";
import {
  adaptStandardSchema,
  type AnyStandardSchema,
  type StandardSchemaV1,
} from "@polyph/schema";

export type PropsSchemaMap = Record<string, AnyStandardSchema>;

type OptionalKeys<T> = {
  [K in keyof T]-?: undefined extends T[K] ? K : never;
}[keyof T];

type RequiredKeys<T> = Exclude<keyof T, OptionalKeys<T>>;

export type InferInputProps<P extends PropsSchemaMap> = {
  [K in RequiredKeys<{
    [K2 in keyof P]: P[K2] extends { ast: { kind: "event" } }
      ? StandardSchemaV1.InferInput<P[K2]> | undefined
      : StandardSchemaV1.InferInput<P[K2]>;
  }>]: P[K] extends { ast: { kind: "event" } }
    ? StandardSchemaV1.InferInput<P[K]> | undefined
    : StandardSchemaV1.InferInput<P[K]>;
} & {
  [K in OptionalKeys<{
    [K2 in keyof P]: P[K2] extends { ast: { kind: "event" } }
      ? StandardSchemaV1.InferInput<P[K2]> | undefined
      : StandardSchemaV1.InferInput<P[K2]>;
  }>]?: P[K] extends { ast: { kind: "event" } }
    ? StandardSchemaV1.InferInput<P[K]> | undefined
    : StandardSchemaV1.InferInput<P[K]>;
};

export type InferOutputProps<P extends PropsSchemaMap> = {
  readonly [K in keyof P]: StandardSchemaV1.InferOutput<P[K]>;
};

export type EventPropKeys<P extends PropsSchemaMap> = {
  [K in keyof P]: P[K] extends { ast: { kind: "event" } } ? K : never;
}[keyof P] &
  string;

/** Payload of an event prop, or `undefined` for `t.event()` without one. */
export type EventPayload<
  P extends PropsSchemaMap,
  K extends keyof P,
> = P[K] extends { ast: { kind: "event"; payload: null } }
  ? undefined
  : StandardSchemaV1.InferOutput<P[K]> extends (payload: infer Arg) => void
    ? Arg
    : undefined;

export function isEventSchema(schema: AnyStandardSchema): boolean {
  const ast = (schema as { ast?: { kind?: unknown } }).ast;
  return Boolean(ast && ast.kind === "event");
}

export function parseProps<P extends PropsSchemaMap>(
  schemaMap: P | undefined,
  rawProps: Record<string, unknown>,
): InferOutputProps<P> {
  if (!schemaMap) {
    return rawProps as InferOutputProps<P>;
  }
  const result: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(schemaMap)) {
    const rawVal = rawProps[key];
    if (isEventSchema(schema)) {
      if (rawVal !== undefined && typeof rawVal !== "function") {
        throw new Error(
          `Invalid event prop "${key}": expected function, received ${typeof rawVal}`,
        );
      }
      result[key] = rawVal;
    } else {
      result[key] = adaptStandardSchema(schema).parse(rawVal);
    }
  }
  return result as InferOutputProps<P>;
}

type ParsedProp =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: unknown };

function parseProp(schema: AnyStandardSchema, rawValue: unknown): ParsedProp {
  try {
    return { ok: true, value: adaptStandardSchema(schema).parse(rawValue) };
  } catch (error) {
    return { ok: false, error };
  }
}

function readParsedProp(parsed: ParsedProp): unknown {
  if (!parsed.ok) throw parsed.error;
  return parsed.value;
}

/**
 * Exposes `rawProps` through their schemas. Each prop is parsed again only when
 * the reactive values it was read from change.
 */
export function createReactivePropsProxy<P extends PropsSchemaMap>(
  schemaMap: P | undefined,
  rawProps: Record<string, unknown>,
): InferOutputProps<P> {
  if (!schemaMap) {
    return rawProps as InferOutputProps<P>;
  }
  const owner = getOwner();
  const memos = new Map<string, Accessor<ParsedProp>>();

  const readProp = (prop: string, schema: AnyStandardSchema): unknown => {
    if (!owner) return readParsedProp(parseProp(schema, rawProps[prop]));
    let memo = memos.get(prop);
    if (!memo) {
      memo = runWithOwner(owner, () =>
        createMemo(() => parseProp(schema, rawProps[prop])),
      )!;
      memos.set(prop, memo);
    }
    return readParsedProp(memo());
  };

  return new Proxy({} as Record<string, unknown>, {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      const schema = schemaMap[prop];
      if (!schema) {
        return rawProps[prop];
      }
      if (isEventSchema(schema)) {
        const rawVal = rawProps[prop];
        if (rawVal !== undefined && typeof rawVal !== "function") {
          throw new Error(
            `Invalid event prop "${prop}": expected function, received ${typeof rawVal}`,
          );
        }
        return rawVal;
      }
      return readProp(prop, schema);
    },
    ownKeys() {
      return Object.keys(schemaMap);
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop === "string" && prop in schemaMap) {
        return { enumerable: true, configurable: true };
      }
      return undefined;
    },
  }) as InferOutputProps<P>;
}
