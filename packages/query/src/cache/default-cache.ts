import type { QueryCachePort, ReadEndpoint } from "../domain/ports";
import type { QueryResult } from "../domain/query-result";

let defaultQueryCache: QueryCachePort | undefined;

export function getDefaultQueryCache(): QueryCachePort {
  if (!defaultQueryCache) {
    throw new Error(
      "No default query cache is set. Call setDefaultQueryCache() first.",
    );
  }
  return defaultQueryCache;
}

export function setDefaultQueryCache(cache: QueryCachePort): void {
  defaultQueryCache = cache;
}

export function query<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  ...args: [TArgsInput] extends [undefined]
    ? [args?: TArgsInput]
    : [args: TArgsInput]
): QueryResult<TData> {
  return getDefaultQueryCache().query(endpoint, args[0]);
}
