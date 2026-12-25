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

/** Raw string fields, such as URL search params; a repeated key holds a list. */
export type RawStringRecord = Readonly<
  Record<string, string | ReadonlyArray<string>>
>;

export function createObjectRecordCoercer(
  shape: Readonly<
    Record<
      string,
      {
        readonly ast?: { readonly kind: string };
        readonly coerceString?: ((raw: string) => unknown) | undefined;
        readonly coerceStringList?:
          | ((raw: ReadonlyArray<string>) => unknown)
          | undefined;
      }
    >
  >,
): (raw: RawStringRecord) => Record<string, unknown> {
  return (raw) => {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(raw)) {
      const fieldSchema = shape[key];
      if (fieldSchema?.coerceStringList) {
        result[key] = fieldSchema.coerceStringList(
          typeof value === "string" ? [value] : value,
        );
        continue;
      }
      const single = typeof value === "string" ? value : value.at(-1) ?? "";
      result[key] = fieldSchema?.coerceString
        ? fieldSchema.coerceString(single)
        : single;
    }
    // A string record cannot represent an empty list, so it is simply absent.
    for (const [key, fieldSchema] of Object.entries(shape)) {
      if (fieldSchema.ast?.kind === "array" && !(key in raw)) {
        result[key] = [];
      }
    }
    return result;
  };
}

export function coerceStringRecord(
  schema: AnyStandardSchema,
  raw: RawStringRecord,
): Record<string, unknown> {
  if (
    "coerceRecord" in schema &&
    typeof (schema as { coerceRecord?: unknown }).coerceRecord === "function"
  ) {
    return (
      schema as {
        coerceRecord: (
          record: RawStringRecord,
        ) => Record<string, unknown>;
      }
    ).coerceRecord(raw);
  }
  return { ...raw };
}
