import type { StandardSchemaV1 } from "../standard-schema/spec";
import { array, object, union } from "./composites";
import { event } from "./event";
import { defaultSchema, optional } from "./modifiers";
import { boolean, date, int, number, string } from "./primitives";

export type {
  AnyTSchema,
  SchemaAst,
  SyncStandardSchemaProps,
  TSchema,
} from "./core";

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
