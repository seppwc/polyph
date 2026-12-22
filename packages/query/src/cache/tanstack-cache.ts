import {
  QueryClient,
  QueryObserver,
  hashKey,
  type DefaultOptions,
  type QueryKey,
} from "@tanstack/query-core";
import { adaptStandardSchema } from "@polyph/schema";
import { assertReadEndpoint } from "../domain/guards";
import type { QueryCachePort, ReadEndpoint } from "../domain/ports";
import {
  createQueryResult,
  normalizeError,
  type QueryResult,
} from "../domain/query-result";

export interface TanStackQueryCacheOptions {
  readonly queryClient?: QueryClient;
  readonly defaultOptions?: DefaultOptions;
}

export interface TanStackQueryCache extends QueryCachePort {
  readonly client: QueryClient;
}

function buildValidatedArgs<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  rawArgs: TArgsInput,
): TArgsOutput {
  const adapter = adaptStandardSchema(endpoint.args);
  return adapter.parse(rawArgs);
}

export function buildQueryKey<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  rawArgs: TArgsInput,
): { readonly queryKey: QueryKey; readonly validatedArgs: TArgsOutput } {
  const validatedArgs = buildValidatedArgs(endpoint, rawArgs);
  return {
    queryKey: [endpoint.id, validatedArgs],
    validatedArgs,
  };
}

export function toQueryResult<TData>(
  status: "pending" | "error" | "success",
  fetchStatus: "fetching" | "paused" | "idle",
  data: TData | undefined,
  error: unknown,
  retry: () => void,
): QueryResult<TData> {
  if (
    status === "pending" ||
    (status === "error" && fetchStatus === "fetching")
  ) {
    return createQueryResult({ status: "loading" }, retry);
  }

  if (status === "error") {
    return createQueryResult(
      { status: "error", error: normalizeError(error) },
      retry,
    );
  }

  return createQueryResult({ status: "ready", data: data as TData }, retry);
}

export function createTanStackQueryCache(
  options: TanStackQueryCacheOptions = {},
): TanStackQueryCache {
  const client =
    options.queryClient ??
    new QueryClient({
      defaultOptions: {
        ...options.defaultOptions,
        queries: {
          retry: false,
          ...options.defaultOptions?.queries,
        },
      },
    });

  function makeRetry(
    queryKey: QueryKey,
    endpoint: ReadEndpoint<any, any, any>,
    validatedArgs: unknown,
  ): () => void {
    return () => {
      void client
        .fetchQuery({
          queryKey,
          queryFn: () => endpoint.run(validatedArgs as any),
        })
        .catch(() => {});
    };
  }

  return {
    client,

    query(endpoint, args) {
      assertReadEndpoint(endpoint);
      const { queryKey, validatedArgs } = buildQueryKey(endpoint, args);

      const existing = client.getQueryState(queryKey);
      if (
        !existing ||
        (existing.status === "pending" && existing.fetchStatus === "idle")
      ) {
        void client
          .fetchQuery({
            queryKey,
            queryFn: () => endpoint.run(validatedArgs as unknown as typeof args),
          })
          .catch(() => {});
      }

      const state = client.getQueryState(queryKey);
      const retry = makeRetry(queryKey, endpoint, validatedArgs);

      if (!state) {
        return toQueryResult<
          typeof endpoint extends ReadEndpoint<any, any, infer D> ? D : never
        >("pending", "fetching", undefined, null, retry);
      }

      return toQueryResult<
        typeof endpoint extends ReadEndpoint<any, any, infer D> ? D : never
      >(state.status, state.fetchStatus, state.data as any, state.error, retry);
    },

    async fetchQuery(endpoint, args) {
      assertReadEndpoint(endpoint);
      const { queryKey, validatedArgs } = buildQueryKey(endpoint, args);
      return client.fetchQuery({
        queryKey,
        queryFn: () => endpoint.run(validatedArgs as unknown as typeof args),
      });
    },

    subscribe(endpoint, args, listener) {
      assertReadEndpoint(endpoint);
      const { queryKey, validatedArgs } = buildQueryKey(endpoint, args);
      const observer = new QueryObserver(client, {
        queryKey,
        queryFn: () => endpoint.run(validatedArgs as unknown as typeof args),
      });

      const retry = makeRetry(queryKey, endpoint, validatedArgs);

      const unsubscribe = observer.subscribe((result) => {
        listener(
          toQueryResult(
            result.status,
            result.fetchStatus,
            result.data as any,
            result.error,
            retry,
          ),
        );
      });

      return () => {
        unsubscribe();
        observer.destroy();
      };
    },

    async invalidate(endpoint, args) {
      assertReadEndpoint(endpoint);
      if (args === undefined) {
        await client.invalidateQueries({
          queryKey: [endpoint.id],
        });
        return;
      }
      const { queryKey } = buildQueryKey(endpoint, args);
      await client.invalidateQueries({
        queryKey,
        exact: true,
      });
    },

    getQueryData(endpoint, args) {
      assertReadEndpoint(endpoint);
      const { queryKey } = buildQueryKey(endpoint, args);
      return client.getQueryData(queryKey);
    },

    setQueryData(endpoint, args, updater) {
      assertReadEndpoint(endpoint);
      const { queryKey } = buildQueryKey(endpoint, args);
      return client.setQueryData<
        typeof endpoint extends ReadEndpoint<any, any, infer D> ? D : never
      >(queryKey, updater);
    },

    async cancelQueries(endpoint, args) {
      assertReadEndpoint(endpoint);
      if (args === undefined) {
        await client.cancelQueries({
          queryKey: [endpoint.id],
        });
        return;
      }
      const { queryKey } = buildQueryKey(endpoint, args);
      await client.cancelQueries({
        queryKey,
        exact: true,
      });
    },

    getCacheKey(endpoint, args) {
      assertReadEndpoint(endpoint);
      const { queryKey } = buildQueryKey(endpoint, args);
      return hashKey(queryKey);
    },

    clear() {
      client.clear();
    },
  };
}

export const createQueryCache = createTanStackQueryCache;
