import type { QueryCachePort, ReadEndpoint } from "../domain/ports";
import type { QueryResult } from "../domain/query-result";
import { createTanStackQueryCache } from "./tanstack-cache";

export let defaultQueryCache: QueryCachePort = createTanStackQueryCache();

export function getDefaultQueryCache(): QueryCachePort {
  return defaultQueryCache;
}

export function setDefaultQueryCache(cache: QueryCachePort): void {
  defaultQueryCache = cache;
}

export function query<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  args: TArgsInput,
): QueryResult<TData> {
  return defaultQueryCache.query(endpoint, args);
}
