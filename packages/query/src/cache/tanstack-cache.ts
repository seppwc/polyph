import {
  QueryClient,
  QueryObserver,
  hashKey,
  type DefaultOptions,
  type QueryKey,
} from "@tanstack/query-core";
import { adaptStandardSchema } from "@polyph/schema";
import { assertReadEndpoint } from "../domain/guards";
import type {
  QueryCacheEvent,
  QueryCachePort,
  QueryCacheSnapshotEntry,
  ReadEndpoint,
} from "../domain/ports";
import {
  createQueryResult,
  normalizeError,
  type QueryResult,
} from "../domain/query-result";

/**
 * Controls how `invalidate` handles inactive queries matching the target key:
 * - `"remove-inactive"` (default): refetches active queries and removes inactive ones so stale data is not shown on revisit.
 * - `"refetch-all"`: refetches both active and inactive matching queries in the background.
 * - `"stale-while-revalidate"`: refetches active queries and marks inactive ones stale.
 */
export type InvalidationPolicy =
  | "remove-inactive"
  | "refetch-all"
  | "stale-while-revalidate";

export interface TanStackQueryCacheOptions {
  readonly queryClient?: QueryClient;
  readonly defaultOptions?: DefaultOptions;
  readonly invalidationPolicy?: InvalidationPolicy;
}

export interface TanStackQueryCache extends QueryCachePort {
  readonly client: QueryClient;
}

function buildValidatedArgs<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  rawArgs: TArgsInput | undefined,
): TArgsOutput {
  if (!endpoint.args) {
    return undefined as TArgsOutput;
  }
  const adapter = adaptStandardSchema(endpoint.args);
  return adapter.parse(rawArgs);
}

export function buildQueryKey<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  rawArgs?: TArgsInput,
): { readonly queryKey: QueryKey; readonly validatedArgs: TArgsOutput } {
  const validatedArgs = buildValidatedArgs(endpoint, rawArgs);
  return {
    queryKey: endpoint.args ? [endpoint.id, validatedArgs] : [endpoint.id],
    validatedArgs,
  };
}

export function toQueryResult<TData>(
  status: "pending" | "error" | "success",
  fetchStatus: "fetching" | "paused" | "idle",
  data: TData | undefined,
  error: unknown,
  retry: () => void,
  refetch: () => void = retry,
): QueryResult<TData> {
  if (
    status === "pending" ||
    (status === "error" && fetchStatus === "fetching")
  ) {
    return createQueryResult({ status: "loading" }, retry, refetch);
  }

  if (status === "error") {
    return createQueryResult(
      { status: "error", error: normalizeError(error) },
      retry,
      refetch,
    );
  }

  return createQueryResult(
    { status: "ready", data: data as TData },
    retry,
    refetch,
  );
}

export function createTanStackQueryCache(
  options: TanStackQueryCacheOptions = {},
): TanStackQueryCache {
  const invalidationPolicy: InvalidationPolicy =
    options.invalidationPolicy ?? "remove-inactive";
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

  const eventListeners = new Set<(event: QueryCacheEvent) => void>();
  let suppressNextSetEvent = false;

  function notifyEvent(event: QueryCacheEvent): void {
    for (const listener of eventListeners) {
      listener(event);
    }
  }

  client.getQueryCache().subscribe((cacheEvent) => {
    if (cacheEvent.type !== "updated") return;
    const { query: q, action } = cacheEvent;
    const queryKey = q.queryKey;
    const endpoint = typeof queryKey[0] === "string" ? queryKey[0] : String(queryKey[0]);
    const args = queryKey.length > 1 ? queryKey[1] : undefined;
    const key = q.queryHash;
    const timestamp = Date.now();

    switch (action.type) {
      case "fetch":
        notifyEvent({ type: "query:fetch", endpoint, key, args, timestamp });
        break;
      case "success":
        notifyEvent({
          type: "query:ready",
          endpoint,
          key,
          args,
          data: action.data,
          timestamp,
        });
        break;
      case "error":
        notifyEvent({
          type: "query:error",
          endpoint,
          key,
          args,
          error: normalizeError(action.error).message,
          timestamp,
        });
        break;
      case "invalidate":
        notifyEvent({ type: "query:invalidate", endpoint, key, args, timestamp });
        break;
      case "setState":
        if (suppressNextSetEvent) {
          suppressNextSetEvent = false;
          break;
        }
        if (q.state.status === "success") {
          notifyEvent({
            type: "query:set",
            endpoint,
            key,
            args,
            data: q.state.data,
            timestamp,
          });
        }
        break;
    }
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

  function makeRefetch(
    queryKey: QueryKey,
    endpoint: ReadEndpoint<any, any, any>,
    validatedArgs: unknown,
  ): () => void {
    return () => {
      void client
        .fetchQuery({
          queryKey,
          queryFn: () => endpoint.run(validatedArgs as any),
          staleTime: 0,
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
      const refetch = makeRefetch(queryKey, endpoint, validatedArgs);

      if (!state) {
        return toQueryResult<
          typeof endpoint extends ReadEndpoint<any, any, infer D> ? D : never
        >("pending", "fetching", undefined, null, retry, refetch);
      }

      return toQueryResult<
        typeof endpoint extends ReadEndpoint<any, any, infer D> ? D : never
      >(
        state.status,
        state.fetchStatus,
        state.data as any,
        state.error,
        retry,
        refetch,
      );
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
      const refetch = makeRefetch(queryKey, endpoint, validatedArgs);

      const unsubscribe = observer.subscribe((result) => {
        listener(
          toQueryResult(
            result.status,
            result.fetchStatus,
            result.data as any,
            result.error,
            retry,
            refetch,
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
      const exact = args !== undefined;
      const queryKey = exact ? buildQueryKey(endpoint, args).queryKey : [endpoint.id];
      const baseFilter = exact ? { queryKey, exact: true as const } : { queryKey };

      if (invalidationPolicy === "refetch-all") {
        await client.invalidateQueries({
          ...baseFilter,
          refetchType: "all",
        });
        return;
      }

      if (invalidationPolicy === "stale-while-revalidate") {
        await client.invalidateQueries(baseFilter);
        return;
      }

      client.removeQueries({
        ...baseFilter,
        type: "inactive",
      });
      await client.invalidateQueries({
        ...baseFilter,
        refetchType: "active",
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

    getSnapshot() {
      const snapshot: Record<string, QueryCacheSnapshotEntry> = {};
      for (const q of client.getQueryCache().getAll()) {
        const queryKey = q.queryKey;
        const endpoint =
          typeof queryKey[0] === "string" ? queryKey[0] : String(queryKey[0]);
        const args = queryKey.length > 1 ? queryKey[1] : undefined;
        const status =
          q.state.status === "pending" ||
          (q.state.status === "error" && q.state.fetchStatus === "fetching")
            ? "loading"
            : q.state.status === "error"
              ? "error"
              : "ready";
        snapshot[q.queryHash] = {
          key: q.queryHash,
          endpoint,
          args,
          status,
          ...(status === "ready" ? { data: q.state.data } : {}),
          ...(status === "error"
            ? { error: normalizeError(q.state.error).message }
            : {}),
        };
      }
      return snapshot;
    },

    subscribeEvents(listener) {
      eventListeners.add(listener);
      return () => {
        eventListeners.delete(listener);
      };
    },

    emitEvent(event) {
      if (
        event.type === "query:optimistic:apply" ||
        event.type === "query:optimistic:rollback"
      ) {
        suppressNextSetEvent = true;
      }
      notifyEvent(event);
    },

    restoreEntry(endpointId, args, state) {
      const queryKey: QueryKey =
        args !== undefined ? [endpointId, args] : [endpointId];
      suppressNextSetEvent = true;
      try {
        if (state.status === "ready") {
          client.setQueryData(queryKey, state.data);
        } else {
          const query = client.getQueryCache().build(client, { queryKey });
          query.setState({
            status: "error",
            error: new Error(state.error),
            fetchStatus: "idle",
          });
        }
      } finally {
        suppressNextSetEvent = false;
      }
    },

    clear() {
      client.clear();
    },
  };
}

export const createQueryCache = createTanStackQueryCache;
