import type { RawStringRecord } from "../coercion/string-coercion";
import type { StandardSchemaV1 } from "../standard-schema/spec";
import {
  createSyncSchemaParsers,
  type SyncSchemaParsers,
} from "../validation/parsers";

export interface StringAst {
  readonly kind: "string";
  readonly min?: number;
  readonly max?: number;
  /** Source of the regular expression the value must match. */
  readonly pattern?: string;
  readonly format?: "email";
}

interface NumericAst<Kind extends "number" | "int"> {
  readonly kind: Kind;
  readonly min?: number;
  readonly max?: number;
}

export type NumberAst = NumericAst<"number">;
export type IntAst = NumericAst<"int">;

export type LiteralValue = string | number | boolean | null;

export type SchemaAst =
  | StringAst
  | NumberAst
  | IntAst
  | { readonly kind: "boolean" }
  | { readonly kind: "date" }
  | { readonly kind: "enum"; readonly values: ReadonlyArray<string> }
  | { readonly kind: "literal"; readonly value: LiteralValue }
  | {
      readonly kind: "array";
      readonly element: SchemaAst;
      readonly min?: number;
      readonly max?: number;
    }
  | { readonly kind: "record"; readonly value: SchemaAst }
  | {
      readonly kind: "object";
      readonly shape: Readonly<Record<string, SchemaAst>>;
    }
  | { readonly kind: "union"; readonly options: ReadonlyArray<SchemaAst> }
  | { readonly kind: "optional"; readonly inner: SchemaAst }
  | { readonly kind: "nullable"; readonly inner: SchemaAst }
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
  readonly coerceStringList?:
    | ((raw: ReadonlyArray<string>) => unknown)
    | undefined;
  readonly coerceRecord?:
    | ((raw: RawStringRecord) => Record<string, unknown>)
    | undefined;
}

export type AnyTSchema = TSchema<any, any, any>;

export interface SchemaCoercers {
  readonly coerceString?: ((raw: string) => unknown) | undefined;
  readonly coerceStringList?:
    | ((raw: ReadonlyArray<string>) => unknown)
    | undefined;
  readonly coerceRecord?:
    | ((raw: RawStringRecord) => Record<string, unknown>)
    | undefined;
}

export function createSchema<Input, Output, Ast extends SchemaAst>(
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
    ...(coercers.coerceStringList
      ? { coerceStringList: coercers.coerceStringList }
      : {}),
    ...(coercers.coerceRecord ? { coerceRecord: coercers.coerceRecord } : {}),
  };
}
