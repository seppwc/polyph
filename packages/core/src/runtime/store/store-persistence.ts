export interface StoreStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export const STORAGE_PREFIX = "polyph:store:";

export function getDefaultStorage(): StoreStorageAdapter | undefined {
  try {
    if (
      typeof globalThis !== "undefined" &&
      "localStorage" in globalThis &&
      globalThis.localStorage
    ) {
      return globalThis.localStorage;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function readPersistedCtx<Ctx extends Record<string, unknown>>(
  storage: StoreStorageAdapter | undefined,
  storageKey: string,
  persistKeys: ReadonlyArray<keyof Ctx & string> | undefined,
  baseCtx: Ctx,
): Ctx {
  if (!storage || !persistKeys || persistKeys.length === 0) {
    return baseCtx;
  }
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return baseCtx;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return baseCtx;
    }
    const record = parsed as Record<string, unknown>;
    const hydrated: Record<string, unknown> = { ...baseCtx };
    for (const key of persistKeys) {
      if (Object.prototype.hasOwnProperty.call(record, key)) {
        hydrated[key] = record[key];
      }
    }
    return hydrated as Ctx;
  } catch {
    return baseCtx;
  }
}

export function writePersistedCtx<Ctx extends Record<string, unknown>>(
  storage: StoreStorageAdapter | undefined,
  storageKey: string,
  persistKeys: ReadonlyArray<keyof Ctx & string> | undefined,
  ctx: Ctx,
): void {
  if (!storage || !persistKeys || persistKeys.length === 0) {
    return;
  }
  try {
    const payload: Record<string, unknown> = {};
    for (const key of persistKeys) {
      payload[key] = ctx[key];
    }
    storage.setItem(storageKey, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / security errors.
  }
}
