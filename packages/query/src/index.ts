export { defineApi } from "./api/index";
export {
  getRegisteredApiSchemas,
  type ApiSchemaSummary,
} from "./api/registry";

export type {
  InvalidationTarget,
  OptimisticConfig,
  QueryCacheEvent,
  QueryCacheEventType,
  QueryCachePort,
  QueryCacheRestoreState,
  QueryCacheSnapshotEntry,
  ReadEndpoint,
  ReadEndpointConfig,
  WriteEndpoint,
  WriteEndpointConfig,
  WriteRunOptions,
} from "./domain/ports";

export type {
  QueryMatchHandlers,
  QueryResult,
  QueryStatus,
} from "./domain/query-result";

export {
  createQueryCache,
  createTanStackQueryCache,
  type InvalidationPolicy,
  type TanStackQueryCache,
  type TanStackQueryCacheOptions,
} from "./cache/tanstack-cache";

export {
  getDefaultQueryCache,
  query,
  setDefaultQueryCache,
} from "./cache/default-cache";
