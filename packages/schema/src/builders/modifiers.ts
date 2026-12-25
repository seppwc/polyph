import type { StandardSchemaV1 } from "../standard-schema/spec";
import { createSchema, type AnyTSchema, type TSchema } from "./core";

export function optional<S extends AnyTSchema>(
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
      coerceStringList: inner.coerceStringList,
      coerceRecord: inner.coerceRecord,
    },
  );
}

/** Accepts null as well, which is how JSON usually says "no value". */
export function nullable<S extends AnyTSchema>(
  inner: S,
): TSchema<
  StandardSchemaV1.InferInput<S> | null,
  StandardSchemaV1.InferOutput<S> | null,
  { readonly kind: "nullable"; readonly inner: S["ast"] }
> {
  return createSchema(
    { kind: "nullable", inner: inner.ast },
    (value) =>
      value === null ? { value: null } : inner["~standard"].validate(value),
    {
      coerceString: inner.coerceString,
      coerceStringList: inner.coerceStringList,
      coerceRecord: inner.coerceRecord,
    },
  );
}

export function defaultSchema<S extends AnyTSchema>(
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
      coerceStringList: inner.coerceStringList,
      coerceRecord: inner.coerceRecord,
    },
  );
}
