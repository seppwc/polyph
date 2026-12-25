/** Copies `value` into JSON-friendly data, dropping functions and symbols. */
export function toSerializable<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }
  const t = typeof value;
  if (t === "string" || t === "number" || t === "boolean") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString() as unknown as T;
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message } as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => toSerializable(item)) as unknown as T;
  }
  if (t === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === "function" || typeof v === "symbol") continue;
      out[k] = toSerializable(v);
    }
    return out as T;
  }
  return undefined as unknown as T;
}
