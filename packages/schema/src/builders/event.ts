import type { StandardSchemaV1 } from "../standard-schema/spec";
import { createSchema, type AnyTSchema, type TSchema } from "./core";

export const event: {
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
