/** Whether Solid stores track this value deeply: plain objects and arrays only. */
export function isReconcilable(
  value: unknown,
): value is Record<string, unknown> | unknown[] {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (Array.isArray(value)) {
    return true;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Copies the plain objects and arrays in `value`. Solid's `reconcile` edits its
 * store in place, so data owned elsewhere must be copied before it goes in.
 */
export function cloneReconcilable<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(cloneReconcilable) as unknown as T;
  }
  if (isReconcilable(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = cloneReconcilable(v);
    }
    return out as T;
  }
  return value;
}
