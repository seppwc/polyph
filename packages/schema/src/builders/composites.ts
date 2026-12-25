import { createObjectRecordCoercer } from "../coercion/string-coercion";
import type { StandardSchemaV1 } from "../standard-schema/spec";
import { checkLength, type ArrayConstraints } from "./constraints";
import {
  createSchema,
  type AnyTSchema,
  type SchemaAst,
  type TSchema,
} from "./core";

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

export function array<S extends AnyTSchema>(
  element: S,
  constraints: ArrayConstraints = {},
): TSchema<
  Array<StandardSchemaV1.InferInput<S>>,
  Array<StandardSchemaV1.InferOutput<S>>,
  {
    readonly kind: "array";
    readonly element: S["ast"];
    readonly min?: number;
    readonly max?: number;
  }
> {
  const { min, max } = constraints;
  const ast = {
    kind: "array",
    element: element.ast,
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
  } as const;
  return createSchema(ast, (value) => {
    if (!Array.isArray(value)) {
      return { issues: [{ message: "Expected array" }] };
    }
    const out: Array<StandardSchemaV1.InferOutput<S>> = [];
    const issues = checkLength(value.length, constraints);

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
  }, {
    coerceStringList: (raw) =>
      raw.map((item) => element.coerceString?.(item) ?? item),
  });
}

export function object<Shape extends Record<string, AnyTSchema>>(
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
      coerceRecord: createObjectRecordCoercer(shape),
    },
  );
}

/** An object with any keys, such as counts by name: `t.record(t.int())`. */
export function record<S extends AnyTSchema>(
  valueSchema: S,
): TSchema<
  Record<string, StandardSchemaV1.InferInput<S>>,
  Record<string, StandardSchemaV1.InferOutput<S>>,
  { readonly kind: "record"; readonly value: S["ast"] }
> {
  return createSchema({ kind: "record", value: valueSchema.ast }, (value) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return { issues: [{ message: "Expected object" }] };
    }
    const entries: Array<[string, StandardSchemaV1.InferOutput<S>]> = [];
    const issues: StandardSchemaV1.Issue[] = [];
    for (const [key, item] of Object.entries(value)) {
      const result = valueSchema["~standard"].validate(item);
      if (result.issues) {
        for (const { message, path = [] } of result.issues) {
          issues.push({ message, path: [key, ...path] });
        }
      } else {
        entries.push([key, result.value]);
      }
    }
    return issues.length > 0 ? { issues } : { value: Object.fromEntries(entries) };
  });
}

export function union<
  const Schemas extends readonly [AnyTSchema, ...AnyTSchema[]],
>(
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
