import type { KeepLiterals } from "../contracts/types";

export function mergeCtx<Ctx extends Record<string, unknown>>(
  prev: Ctx,
  partial: Partial<Ctx> | KeepLiterals | void | null,
): Ctx {
  if (!partial || typeof partial !== "object") {
    return prev;
  }
  const keys = Object.keys(partial) as Array<keyof Ctx & string>;
  let changed = false;
  for (const key of keys) {
    if (!Object.is(prev[key], partial[key])) {
      changed = true;
      break;
    }
  }
  if (!changed) {
    return prev;
  }
  return Object.freeze({ ...prev, ...partial });
}

export function normalizeError(err: unknown): Error {
  if (err instanceof Error) {
    return err;
  }
  return new Error(typeof err === "string" ? err : String(err));
}
