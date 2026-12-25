import type { StandardSchemaV1 } from "../standard-schema/spec";
import { array, object, record, union } from "./composites";
import { event } from "./event";
import { defaultSchema, nullable, optional } from "./modifiers";
import {
  boolean,
  date,
  email,
  enumOf,
  int,
  literal,
  number,
  string,
} from "./primitives";

export type {
  AnyTSchema,
  SchemaAst,
  SyncStandardSchemaProps,
  TSchema,
} from "./core";

export const t = {
  string,
  email,
  number,
  int,
  boolean,
  date,
  enum: enumOf,
  literal,
  array,
  object,
  record,
  union,
  optional,
  nullable,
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
