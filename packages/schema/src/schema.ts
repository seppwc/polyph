import {
  createSyncSchemaParsers,
  type AnyStandardSchema,
  type SyncSchemaParsers,
  type StandardSchemaV1,
} from "./standard-schema";

export type SchemaAst =
  | { readonly kind: "string" }
  | { readonly kind: "number" }
  | { readonly kind: "int" }
  | { readonly kind: "boolean" }
  | { readonly kind: "date" }
  | { readonly kind: "array"; readonly element: SchemaAst }
  | {
      readonly kind: "object";
      readonly shape: Readonly<Record<string, SchemaAst>>;
    }
  | { readonly kind: "union"; readonly options: ReadonlyArray<SchemaAst> }
  | { readonly kind: "optional"; readonly inner: SchemaAst }
  | {
      readonly kind: "default";
      readonly inner: SchemaAst;
      readonly defaultValue: unknown;
    }
  | { readonly kind: "event"; readonly payload: SchemaAst | null };

export interface SyncStandardSchemaProps<Input = unknown, Output = Input>
  extends StandardSchemaV1.Props<Input, Output> {
  readonly validate: (value: unknown) => StandardSchemaV1.Result<Output>;
}

export interface TSchema<
  Input = unknown,
  Output = Input,
  Ast extends SchemaAst = SchemaAst,
> extends StandardSchemaV1<Input, Output>,
    SyncSchemaParsers<Output> {
  readonly ast: Ast;
  readonly "~standard": SyncStandardSchemaProps<Input, Output>;
  readonly coerceString?: ((raw: string) => unknown) | undefined;
  readonly coerceRecord?:
    | ((raw: Readonly<Record<string, string>>) => Record<string, unknown>)
    | undefined;
}

export type AnyTSchema = TSchema<any, any, any>;

type Prettify<T> = { [K in keyof T]: T[K] } & {};

type ObjectOutput<Shape extends Record<string, AnyTSchema>> = Prettify<
  {
    [K in keyof Shape as undefined extends StandardSchemaV1.InferOutput<
      Shape[K]
    >
      ? never
      : K]: StandardSchemaV1.InferOutput<Shape[K]>;
  } & {
    [K in keyof Shape as undefined extends StandardSchemaV1.InferOutput<
      Shape[K]
    >
      ? K
      : never]?: StandardSchemaV1.InferOutput<Shape[K]>;
  }
>;

type ObjectInput<Shape extends Record<string, AnyTSchema>> = Prettify<
  {
    [K in keyof Shape as undefined extends StandardSchemaV1.InferInput<Shape[K]>
      ? never
      : K]: StandardSchemaV1.InferInput<Shape[K]>;
  } & {
    [K in keyof Shape as undefined extends StandardSchemaV1.InferInput<Shape[K]>
      ? K
      : never]?: StandardSchemaV1.InferInput<Shape[K]>;
  }
>;

interface SchemaCoercers {
  readonly coerceString?: ((raw: string) => unknown) | undefined;
  readonly coerceRecord?:
    | ((raw: Readonly<Record<string, string>>) => Record<string, unknown>)
    | undefined;
}

function createSchema<Input, Output, Ast extends SchemaAst>(
  ast: Ast,
  validate: (value: unknown) => StandardSchemaV1.Result<NoInfer<Output>>,
  coercers: SchemaCoercers = {},
): TSchema<Input, Output, Ast> {
  const { safeParse, parse } = createSyncSchemaParsers<Output>(validate);

  return {
    ast,
    "~standard": {
      version: 1,
      vendor: "polyph",
      validate,
    },
    safeParse,
    parse,
    ...(coercers.coerceString ? { coerceString: coercers.coerceString } : {}),
    ...(coercers.coerceRecord ? { coerceRecord: coercers.coerceRecord } : {}),
  };
}

function coerceNumberString(raw: string): unknown {
  if (raw.trim() === "") return raw;
  const num = Number(raw);
  return Number.isNaN(num) ? raw : num;
}

function coerceBooleanString(raw: string): unknown {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return raw;
}

function string(): TSchema<string, string, { readonly kind: "string" }> {
  return createSchema({ kind: "string" }, (value) =>
    typeof value === "string"
      ? { value }
      : { issues: [{ message: "Expected string" }] },
  );
}

function number(): TSchema<number, number, { readonly kind: "number" }> {
  return createSchema(
    { kind: "number" },
    (value) =>
      typeof value === "number" && Number.isFinite(value)
        ? { value }
        : { issues: [{ message: "Expected finite number" }] },
    { coerceString: coerceNumberString },
  );
}

function int(): TSchema<number, number, { readonly kind: "int" }> {
  return createSchema(
    { kind: "int" },
    (value) =>
      typeof value === "number" && Number.isInteger(value)
        ? { value }
        : { issues: [{ message: "Expected integer" }] },
    { coerceString: coerceNumberString },
  );
}

function boolean(): TSchema<boolean, boolean, { readonly kind: "boolean" }> {
  return createSchema(
    { kind: "boolean" },
    (value) =>
      typeof value === "boolean"
        ? { value }
        : { issues: [{ message: "Expected boolean" }] },
    { coerceString: coerceBooleanString },
  );
}

function date(): TSchema<Date, Date, { readonly kind: "date" }> {
  return createSchema({ kind: "date" }, (value) =>
    value instanceof Date && !Number.isNaN(value.getTime())
      ? { value }
      : { issues: [{ message: "Expected valid Date" }] },
  );
}

function array<S extends AnyTSchema>(
  element: S,
): TSchema<
  Array<StandardSchemaV1.InferInput<S>>,
  Array<StandardSchemaV1.InferOutput<S>>,
  { readonly kind: "array"; readonly element: S["ast"] }
> {
  return createSchema({ kind: "array", element: element.ast }, (value) => {
    if (!Array.isArray(value)) {
      return { issues: [{ message: "Expected array" }] };
    }
    const out: Array<StandardSchemaV1.InferOutput<S>> = [];
    const issues: StandardSchemaV1.Issue[] = [];

    for (let i = 0; i < value.length; i++) {
      const res = element["~standard"].validate(value[i]);
      if (res.issues) {
        for (const issue of res.issues) {
          issues.push({
            message: issue.message,
            path: issue.path ? [i, ...issue.path] : [i],
          });
        }
      } else {
        out.push(res.value);
      }
    }

    if (issues.length > 0) {
      return { issues };
    }
    return { value: out };
  });
}

function object<Shape extends Record<string, AnyTSchema>>(
  shape: Shape,
): TSchema<
  ObjectInput<Shape>,
  ObjectOutput<Shape>,
  {
    readonly kind: "object";
    readonly shape: { readonly [K in keyof Shape]: Shape[K]["ast"] };
  }
> {
  const keys = Object.keys(shape);
  const shapeAst: Record<string, SchemaAst> = {};
  for (const key of keys) {
    shapeAst[key] = shape[key]!.ast;
  }

  return createSchema(
    {
      kind: "object",
      shape: shapeAst as { readonly [K in keyof Shape]: Shape[K]["ast"] },
    },
    (value) => {
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return { issues: [{ message: "Expected object" }] };
      }

      const record = value as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      const issues: StandardSchemaV1.Issue[] = [];

      for (const key of keys) {
        const fieldSchema = shape[key]!;
        const res = fieldSchema["~standard"].validate(record[key]);
        if (res.issues) {
          for (const issue of res.issues) {
            issues.push({
              message: issue.message,
              path: issue.path ? [key, ...issue.path] : [key],
            });
          }
        } else if (res.value !== undefined) {
          out[key] = res.value;
        }
      }

      if (issues.length > 0) {
        return { issues };
      }
      return { value: out as ObjectOutput<Shape> };
    },
    {
      coerceRecord: (raw) => {
        const result: Record<string, unknown> = {};
        for (const [key, val] of Object.entries(raw)) {
          const fieldSchema = shape[key];
          result[key] = fieldSchema?.coerceString
            ? fieldSchema.coerceString(val)
            : val;
        }
        return result;
      },
    },
  );
}

function union<const Schemas extends readonly [AnyTSchema, ...AnyTSchema[]]>(
  ...schemas: Schemas
): TSchema<
  StandardSchemaV1.InferInput<Schemas[number]>,
  StandardSchemaV1.InferOutput<Schemas[number]>,
  {
    readonly kind: "union";
    readonly options: ReadonlyArray<SchemaAst>;
  }
> {
  if (schemas.length === 0) {
    throw new Error("t.union requires at least one schema");
  }

  return createSchema(
    { kind: "union", options: schemas.map((s) => s.ast) },
    (value) => {
      for (const schema of schemas) {
        const res = schema["~standard"].validate(value);
        if (!res.issues) {
          return {
            value: res.value as StandardSchemaV1.InferOutput<Schemas[number]>,
          };
        }
      }
      return { issues: [{ message: "Value did not match any union member" }] };
    },
  );
}

function optional<S extends AnyTSchema>(
  inner: S,
): TSchema<
  StandardSchemaV1.InferInput<S> | undefined,
  StandardSchemaV1.InferOutput<S> | undefined,
  { readonly kind: "optional"; readonly inner: S["ast"] }
> {
  return createSchema(
    { kind: "optional", inner: inner.ast },
    (value) => {
      if (value === undefined) {
        return { value: undefined };
      }
      return inner["~standard"].validate(value);
    },
    {
      coerceString: inner.coerceString,
      coerceRecord: inner.coerceRecord,
    },
  );
}

function defaultSchema<S extends AnyTSchema>(
  inner: S,
  defaultValue: NoInfer<StandardSchemaV1.InferOutput<S>>,
): TSchema<
  StandardSchemaV1.InferInput<S> | undefined,
  StandardSchemaV1.InferOutput<S>,
  {
    readonly kind: "default";
    readonly inner: S["ast"];
    readonly defaultValue: StandardSchemaV1.InferOutput<S>;
  }
> {
  return createSchema(
    { kind: "default", inner: inner.ast, defaultValue },
    (value) => {
      if (value === undefined) {
        return { value: defaultValue };
      }
      return inner["~standard"].validate(value);
    },
    {
      coerceString: inner.coerceString,
      coerceRecord: inner.coerceRecord,
    },
  );
}

const event: {
  (): TSchema<
    () => void,
    () => void,
    { readonly kind: "event"; readonly payload: null }
  >;
  <S extends AnyTSchema>(
    payloadSchema: S,
  ): TSchema<
    (payload: StandardSchemaV1.InferOutput<S>) => void,
    (payload: StandardSchemaV1.InferOutput<S>) => void,
    { readonly kind: "event"; readonly payload: S["ast"] }
  >;
} = (payloadSchema?: AnyTSchema): AnyTSchema => {
  return createSchema(
    { kind: "event", payload: payloadSchema ? payloadSchema.ast : null },
    (value) =>
      typeof value === "function"
        ? { value: value as (...args: any[]) => void }
        : { issues: [{ message: "Expected event handler function" }] },
  );
};

export function coerceStringRecord(
  schema: AnyStandardSchema,
  raw: Readonly<Record<string, string>>,
): Record<string, unknown> {
  if (
    "coerceRecord" in schema &&
    typeof (schema as { coerceRecord?: unknown }).coerceRecord === "function"
  ) {
    return (
      schema as {
        coerceRecord: (
          record: Readonly<Record<string, string>>,
        ) => Record<string, unknown>;
      }
    ).coerceRecord(raw);
  }
  return { ...raw };
}

export const t = {
  string,
  number,
  int,
  boolean,
  date,
  array,
  object,
  union,
  optional,
  default: defaultSchema,
  event,
} as const;

// eslint-disable-next-line no-redeclare
export namespace t {
  export type infer<S extends StandardSchemaV1> =
    StandardSchemaV1.InferOutput<S>;
  export type input<S extends StandardSchemaV1> =
    StandardSchemaV1.InferInput<S>;
}
