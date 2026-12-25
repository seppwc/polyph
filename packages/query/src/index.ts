import { read, write } from "./api/index";
import {
  query as queryFn,
  setDefaultQueryCache as setDefaultCache,
} from "./cache/default-cache";
import { createTanStackQueryCache as createDefaultCache } from "./cache/tanstack-cache";

setDefaultCache(createDefaultCache());

export const query = Object.assign(queryFn, {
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
  getDefaultQueryCache,
  setDefaultQueryCache,
} from "./cache/default-cache";
