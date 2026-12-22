export {
  defineApi,
  type InvalidationTarget,
  type OptimisticConfig,
  type QueryCachePort,
  type QueryMatchHandlers,
  type QueryResult,
  type QueryStatus,
  type ReadEndpoint,
  type ReadEndpointConfig,
  type WriteEndpoint,
  type WriteEndpointConfig,
  type WriteRunOptions,
} from "./api";

export {
  createQueryCache,
  createTanStackQueryCache,
  getDefaultQueryCache,
  query,
  setDefaultQueryCache,
  type TanStackQueryCache,
  type TanStackQueryCacheOptions,
} from "./query-cache";
