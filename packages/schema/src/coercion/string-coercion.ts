import type { AnyStandardSchema } from "../standard-schema/spec";

export function coerceNumberString(raw: string): unknown {
  if (raw.trim() === "") return raw;
  const num = Number(raw);
  return Number.isNaN(num) ? raw : num;
}

export function coerceBooleanString(raw: string): unknown {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return raw;
}

export function createObjectRecordCoercer(
  shape: Readonly<
    Record<
      string,
      { readonly coerceString?: ((raw: string) => unknown) | undefined }
    >
  >,
): (raw: Readonly<Record<string, string>>) => Record<string, unknown> {
  return (raw) => {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(raw)) {
      const fieldSchema = shape[key];
      result[key] = fieldSchema?.coerceString
        ? fieldSchema.coerceString(val)
        : val;
    }
    return result;
  };
}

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
