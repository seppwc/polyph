import {
  createSyncSchemaParsers,
  type SyncSchemaParsers,
} from "../validation/parsers";
import { SchemaError, type SafeParseResult } from "../validation/result";
import type { AnyStandardSchema, StandardSchemaV1 } from "./spec";

export function isStandardSchema(value: unknown): value is AnyStandardSchema {
  if (
    value === null ||
    (typeof value !== "object" && typeof value !== "function")
  ) {
    return false;
  }
  if (!("~standard" in value)) {
    return false;
  }
  const std = (value as { "~standard": unknown })["~standard"];
  return (
    std !== null &&
    typeof std === "object" &&
    "version" in std &&
    (std as { version: unknown }).version === 1 &&
    "validate" in std &&
    typeof (std as { validate: unknown }).validate === "function"
  );
}

export function isPromiseLike<T>(value: unknown): value is Promise<T> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    "then" in value &&
    typeof (value as { then: unknown }).then === "function"
  );
}

export interface AdaptedStandardSchema<Input, Output>
  extends StandardSchemaV1<Input, Output>,
    SyncSchemaParsers<Output> {
  readonly ast: { readonly kind: "external"; readonly vendor: string };
  safeParseAsync(value: unknown): Promise<SafeParseResult<Output>>;
  parseAsync(value: unknown): Promise<Output>;
}

/**
 * Wraps any external Standard Schema v1 validator (e.g. Zod, Valibot, ArkType)
 * into a uniform Polyph validator interface for API and route boundaries.
 */
export function adaptStandardSchema<S extends AnyStandardSchema>(
  schema: S,
): AdaptedStandardSchema<
  StandardSchemaV1.InferInput<S>,
  StandardSchemaV1.InferOutput<S>
> {
  type Input = StandardSchemaV1.InferInput<S>;
  type Output = StandardSchemaV1.InferOutput<S>;

  const std = schema["~standard"];

  const { safeParse, parse } = createSyncSchemaParsers<Output>((value) => {
    const result = std.validate(value);
    if (isPromiseLike(result)) {
      throw new SchemaError(
        [
          {
            message: `Validator "${std.vendor}" returned a Promise; use safeParseAsync/parseAsync instead`,
          },
        ],
        `Validator "${std.vendor}" is asynchronous; use parseAsync or safeParseAsync`,
      );
    }
    return result as StandardSchemaV1.Result<Output>;
  });

  const safeParseAsync = async (
    value: unknown,
  ): Promise<SafeParseResult<Output>> => {
    const result = await std.validate(value);
    if (result.issues) {
      return { success: false, issues: result.issues };
    }
    return { success: true, data: result.value as Output };
  };

  const parseAsync = async (value: unknown): Promise<Output> => {
    const res = await safeParseAsync(value);
    if (!res.success) {
      throw new SchemaError(res.issues);
    }
    return res.data;
  };

  return {
    "~standard": std as StandardSchemaV1.Props<Input, Output>,
    ast: { kind: "external", vendor: std.vendor },
    safeParse,
    parse,
    safeParseAsync,
    parseAsync,
  };
}
