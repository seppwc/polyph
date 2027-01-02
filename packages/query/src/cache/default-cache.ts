import type { QueryCachePort, ReadEndpoint } from "../domain/ports";
import type { QueryResult } from "../domain/query-result";
import { createTanStackQueryCache } from "./tanstack-cache";

type CacheListener = (cache: QueryCachePort) => void;

let defaultQueryCache: QueryCachePort | undefined;
const waitingListeners = new Set<CacheListener>();

/** Returns the default cache, and creates it when there is none yet. */
export function getDefaultQueryCache(): QueryCachePort {
  if (!defaultQueryCache) {
    setDefaultQueryCache(createTanStackQueryCache());
  }
  return defaultQueryCache!;
}

export function setDefaultQueryCache(cache: QueryCachePort): void {
  defaultQueryCache = cache;
  for (const listener of waitingListeners) {
    listener(cache);
  }
  waitingListeners.clear();
}

/**
 * Returns the default cache if there is one. Unlike `getDefaultQueryCache`,
 * this does not add the cache to the bundle of an app without endpoints.
 *
 * @internal
 */
export function findDefaultQueryCache(): QueryCachePort | undefined {
  return defaultQueryCache;
}

/**
 * Calls `listener` once with the default cache: now, or when it is created.
 * Returns a function that stops waiting.
 *
 * @internal
 */
export function whenDefaultQueryCache(listener: CacheListener): () => void {
  if (defaultQueryCache) {
    listener(defaultQueryCache);
    return () => {};
  }
  waitingListeners.add(listener);
  return () => {
    waitingListeners.delete(listener);
  };
}

export function query<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  ...args: [TArgsInput] extends [undefined]
    ? [args?: TArgsInput]
    : [args: TArgsInput]
): QueryResult<TData> {
  return getDefaultQueryCache().query(endpoint, args[0]);
}
