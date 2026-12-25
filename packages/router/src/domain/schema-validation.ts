import {
  adaptStandardSchema,
  coerceStringRecord,
  type AnyStandardSchema,
  type RawStringRecord,
} from "@polyph/schema";

export function validateWithSchemas(
  schemas: ReadonlyArray<AnyStandardSchema>,
  rawParams: Record<string, unknown>,
  coerceStrings: boolean,
): { readonly success: true; readonly data: Record<string, unknown> } | { readonly success: false } {
  let merged: Record<string, unknown> = {};
  for (const schema of schemas) {
    const input = coerceStrings
      ? coerceStringRecord(schema, rawParams as RawStringRecord)
      : rawParams;
    const res = adaptStandardSchema(schema).safeParse(input);
    if (!res.success) {
      return { success: false };
    }
    if (typeof res.data === "object" && res.data !== null) {
      merged = { ...merged, ...(res.data as Record<string, unknown>) };
    }
  }
  return { success: true, data: merged };
}

export function validateSearch(
  searchSchema: AnyStandardSchema | undefined,
  rawSearch: Record<string, unknown>,
  coerceStrings: boolean,
): { readonly success: true; readonly data: Record<string, unknown> } | { readonly success: false } {
  if (!searchSchema) {
    return { success: true, data: { ...rawSearch } };
  }
  const input = coerceStrings
    ? coerceStringRecord(searchSchema, rawSearch as RawStringRecord)
    : rawSearch;
  const res = adaptStandardSchema(searchSchema).safeParse(input);
  if (!res.success) {
    return { success: false };
  }
  return {
    success: true,
    data:
      typeof res.data === "object" && res.data !== null
        ? (res.data as Record<string, unknown>)
        : {},
  };
}

export function parseParamsWithSchemas(
  schemas: ReadonlyArray<AnyStandardSchema>,
  rawParams: Record<string, unknown>,
): Record<string, unknown> {
  if (schemas.length === 0) {
    return {};
  }
  return schemas.reduce<Record<string, unknown>>((acc, schema) => {
    const parsed = adaptStandardSchema(schema).parse(rawParams);
    return typeof parsed === "object" && parsed !== null
      ? { ...acc, ...(parsed as Record<string, unknown>) }
      : acc;
  }, {});
}

export function parseSearchWithSchema(
  searchSchema: AnyStandardSchema | undefined,
  rawSearch: unknown,
): Record<string, unknown> {
  if (!searchSchema) {
    return {};
  }
  const searchInputObj =
    typeof rawSearch === "object" && rawSearch !== null
      ? (rawSearch as Record<string, unknown>)
      : {};
  return adaptStandardSchema(searchSchema).parse(searchInputObj) as Record<
    string,
    unknown
  >;
}
