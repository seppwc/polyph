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

export type EventPayload<P extends PropsSchemaMap, K extends keyof P> =
  StandardSchemaV1.InferOutput<P[K]> extends (payload: infer Arg) => void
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

export function createReactivePropsProxy<P extends PropsSchemaMap>(
  schemaMap: P | undefined,
  rawProps: Record<string, unknown>,
): InferOutputProps<P> {
  if (!schemaMap) {
    return rawProps as InferOutputProps<P>;
  }
  return new Proxy({} as Record<string, unknown>, {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      const schema = schemaMap[prop];
      const rawVal = rawProps[prop];
      if (!schema) {
        return rawVal;
      }
      if (isEventSchema(schema)) {
        if (rawVal !== undefined && typeof rawVal !== "function") {
          throw new Error(
            `Invalid event prop "${prop}": expected function, received ${typeof rawVal}`,
          );
        }
        return rawVal;
      }
      return adaptStandardSchema(schema).parse(rawVal);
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
