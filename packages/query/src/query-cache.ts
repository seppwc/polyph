import {
  QueryClient,
  QueryObserver,
  hashKey,
  type DefaultOptions,
  type QueryKey,
} from "@tanstack/query-core";
import { adaptStandardSchema } from "@polyph/schema";
import {
  registerDefaultQueryCacheResolver,
  type QueryCachePort,
  type QueryMatchHandlers,
  type QueryResult,
  type ReadEndpoint,
} from "./api";

export interface TanStackQueryCacheOptions {
  readonly queryClient?: QueryClient;
  readonly defaultOptions?: DefaultOptions;
}

export interface TanStackQueryCache extends QueryCachePort {
  readonly client: QueryClient;
}

function assertReadEndpoint(
  endpoint: unknown,
): asserts endpoint is ReadEndpoint<any, any, any> {
  if (
    !endpoint ||
    typeof endpoint !== "object" ||
    (endpoint as { kind?: unknown }).kind !== "read"
  ) {
    const kind =
      endpoint && typeof endpoint === "object"
        ? String((endpoint as { kind?: unknown }).kind)
        : typeof endpoint;
    throw new Error(
      `POLYPH511: query() requires a "read" endpoint defined with defineApi.read(), received "${kind}".`,
    );
  }
}

function normalizeError(err: unknown): Error {
  if (err instanceof Error) {
    return err;
  }
  return new Error(typeof err === "string" ? err : String(err));
}

function buildValidatedArgs<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  rawArgs: TArgsInput,
): TArgsOutput {
  const adapter = adaptStandardSchema(endpoint.args);
  return adapter.parse(rawArgs);
}

function buildQueryKey<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  rawArgs: TArgsInput,
): { readonly queryKey: QueryKey; readonly validatedArgs: TArgsOutput } {
  const validatedArgs = buildValidatedArgs(endpoint, rawArgs);
  return {
    queryKey: [endpoint.id, validatedArgs],
    validatedArgs,
  };
}

function assertExhaustiveHandlers<TData, TResult>(
  handlers: QueryMatchHandlers<TData, TResult>,
): void {
  if (
    !handlers ||
    typeof handlers.loading !== "function" ||
    typeof handlers.error !== "function" ||
    typeof handlers.ready !== "function"
  ) {
    throw new Error(
      "POLYPH510: .match() requires exhaustive { loading, error, ready } handlers.",
    );
  }
}

function buildQueryResult<TData>(
  state:
    | { readonly status: "loading" }
    | { readonly status: "error"; readonly error: Error }
    | { readonly status: "ready"; readonly data: TData },
  retry: () => void,
): QueryResult<TData> {
  const match = <TResult>(
    handlers: QueryMatchHandlers<TData, TResult>,
  ): TResult => {
    assertExhaustiveHandlers(handlers);
    switch (state.status) {
      case "loading":
        return handlers.loading();
      case "error":
        return handlers.error(state.error, retry);
      case "ready":
        return handlers.ready(state.data);
    }
  };

  switch (state.status) {
    case "loading":
      return { status: "loading", data: undefined, error: null, retry, match };
    case "error":
      return {
        status: "error",
        data: undefined,
        error: state.error,
        retry,
        match,
      };
    case "ready":
      return {
        status: "ready",
        data: state.data,
        error: null,
        retry,
        match,
      };
  }
}

function toQueryResult<TData>(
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
    return buildQueryResult({ status: "loading" }, retry);
  }

  if (status === "error") {
    return buildQueryResult({ status: "error", error: normalizeError(error) }, retry);
  }

  return buildQueryResult({ status: "ready", data: data as TData }, retry);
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

let defaultQueryCache: QueryCachePort = createTanStackQueryCache();

export function getDefaultQueryCache(): QueryCachePort {
  return defaultQueryCache;
}

export function setDefaultQueryCache(cache: QueryCachePort): void {
  defaultQueryCache = cache;
}

registerDefaultQueryCacheResolver(getDefaultQueryCache);

export function query<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  args: TArgsInput,
): QueryResult<TData> {
  return defaultQueryCache.query(endpoint, args);
}
