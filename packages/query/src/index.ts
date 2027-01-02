import { read, write } from "./api/index";
import { query as queryFn } from "./cache/default-cache";

export const query = /* #__PURE__ */ Object.assign(queryFn, {
  read,
  write,
} as const);

export {
  getRegisteredApiSchemas,
  type ApiSchemaSummary,
} from "./api/registry";

export type {
  BoundEndpoint,
  BoundReadEndpoint,
  BoundWriteEndpoint,
  EndpointBindingSelector,
  EndpointBindingSource,
  InvalidationTarget,
  OptimisticConfig,
  ReadBindingOptions,
  QueryCacheEvent,
  QueryCacheEventType,
  QueryCachePort,
  QueryCacheRestoreState,
  QueryCacheSnapshotEntry,
  ReadEndpoint,
  ReadEndpointConfig,
  ReadEndpointNoArgsConfig,
  WriteEndpoint,
  WriteEndpointConfig,
  WriteEndpointNoArgsConfig,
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
  findDefaultQueryCache,
  getDefaultQueryCache,
  setDefaultQueryCache,
  whenDefaultQueryCache,
} from "./cache/default-cache";
