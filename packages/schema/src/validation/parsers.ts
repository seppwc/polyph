import type { StandardSchemaV1 } from "../standard-schema/spec";
import { SchemaError, type SafeParseResult } from "./result";

export interface SyncSchemaParsers<Output> {
  safeParse(value: unknown): SafeParseResult<Output>;
  parse(value: unknown): Output;
}

export function createSyncSchemaParsers<Output>(
  validateSync: (value: unknown) => StandardSchemaV1.Result<Output>,
): SyncSchemaParsers<Output> {
  const safeParse = (value: unknown): SafeParseResult<Output> => {
    const result = validateSync(value);
    if (result.issues) {
      return { success: false, issues: result.issues };
    }
    return { success: true, data: result.value };
  };

  const parse = (value: unknown): Output => {
    const res = safeParse(value);
    if (!res.success) {
      throw new SchemaError(res.issues);
    }
    return res.data;
  };

  return { safeParse, parse };
}
