import { findDefaultQueryCache, type QueryCachePort } from "@polyph/query";
import type { MountRegistry } from "../registry/registry";

/** Returns the app's cache, or the default one that endpoints create. */
export function resolveQueryCache(
  registry: MountRegistry | undefined,
): QueryCachePort {
  const cache = registry?.queryCache ?? findDefaultQueryCache();
  if (!cache) {
    throw new Error(
      "No query cache is set. Declare endpoints with query.read() or query.write().",
    );
  }
  return cache;
}
