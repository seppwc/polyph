import {
  createComputed,
  createSignal,
  createMemo,
  getOwner,
  onCleanup,
  untrack,
  useContext,
} from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import {
  getDefaultQueryCache,
  query as baseQuery,
  type BoundReadEndpoint,
  type EndpointBindingSource,
  type QueryCachePort,
  type QueryMatchHandlers,
  type QueryResult,
  type ReadEndpoint,
} from "@polyph/query";
import { MountRegistryContext } from "../registry/registry";
import { scheduleUpdate } from "./scheduler";

function isReconcilable(
  value: unknown,
): value is Record<string, unknown> | unknown[] {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (Array.isArray(value)) {
    return true;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneReconcilable<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(cloneReconcilable) as unknown as T;
  }
  if (isReconcilable(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = cloneReconcilable(v);
    }
    return out as T;
  }
  return value;
}

function createIdleResult<TData>(): QueryResult<TData> {
  return {
    status: "idle",
    data: undefined,
    error: null,
    retry: () => {},
    refetch: () => {},
    match<TResult>(handlers: QueryMatchHandlers<TData, TResult>): TResult {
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
      return handlers.idle ? handlers.idle() : (undefined as TResult);
    },
  };
}

function createInitialLoadingResult<TData>(): QueryResult<TData> {
  return {
    status: "loading",
    data: undefined,
    error: null,
    retry: () => {},
    refetch: () => {},
    match<TResult>(handlers: QueryMatchHandlers<TData, TResult>): TResult {
      return handlers.loading();
    },
  };
}

function createReactiveQueryResult<TData>(
  result: () => QueryResult<TData>,
  resultListeners: Set<(next: QueryResult<TData>) => void>,
): QueryResult<TData> {
  return {
    get status() {
      return result().status;
    },
    get data() {
      return result().data;
    },
    get error() {
      return result().error;
    },
    get retry() {
      return result().retry;
    },
    get refetch() {
      return result().refetch;
    },
    /**
     * Reactive boundary adapter: returns a Solid `createMemo` accessor typed as
     * `TResult` so JSX expressions (`{res.match({ ... })}`) remain ergonomic and
     * compatible with dom-expressions fine-grained updates.
     */
    match<TResult>(handlers: QueryMatchHandlers<TData, TResult>): TResult {
      if (
        !handlers ||
        typeof handlers.loading !== "function" ||
        typeof handlers.error !== "function" ||
        typeof handlers.ready !== "function"
      ) {
        result().match(handlers);
      }

      type BranchState =
        | { readonly kind: "idle" }
        | { readonly kind: "loading" }
        | { readonly kind: "error"; readonly error: Error; readonly retry: () => void }
        | { readonly kind: "ready-store" }
        | { readonly kind: "ready-value"; readonly value: TData };

      const [readyStore, setReadyStore] = createStore<{
        value: TData | undefined;
      }>({ value: undefined });

      const [branch, setBranch] = createSignal<BranchState>(
        { kind: "loading" },
        {
          equals: (prev, next) => {
            if (prev.kind !== next.kind) return false;
            if (prev.kind === "idle") return true;
            if (prev.kind === "loading") return true;
            if (prev.kind === "error" && next.kind === "error") {
              return prev.error === next.error;
            }
            if (prev.kind === "ready-store") return true;
            if (prev.kind === "ready-value" && next.kind === "ready-value") {
              return Object.is(prev.value, next.value);
            }
            return false;
          },
        },
      );

      const applyResult = (current: QueryResult<TData>) => {
        if (current.status === "idle") {
          setBranch({ kind: "idle" });
          return;
        }
        if (current.status === "loading") {
          setBranch({ kind: "loading" });
          return;
        }
        if (current.status === "error") {
          setBranch({
            kind: "error",
            error: current.error,
            retry: current.retry,
          });
          return;
        }
        if (isReconcilable(current.data)) {
          setReadyStore("value", reconcile(cloneReconcilable(current.data)));
          setBranch((prev) =>
            prev.kind === "ready-store" ? prev : { kind: "ready-store" },
          );
          return;
        }
        setBranch({ kind: "ready-value", value: current.data });
      };

      applyResult(untrack(() => result()));
      resultListeners.add(applyResult);
      onCleanup(() => {
        resultListeners.delete(applyResult);
      });

      const memoized = createMemo(() => {
        const currentBranch = branch();
        switch (currentBranch.kind) {
          case "idle":
            return handlers.idle ? handlers.idle() : (undefined as TResult);
          case "loading":
            return handlers.loading();
          case "error":
            return handlers.error(currentBranch.error, currentBranch.retry);
          case "ready-store":
            return handlers.ready(readyStore.value as TData);
          case "ready-value":
            return handlers.ready(currentBranch.value);
        }
      });

      return memoized as unknown as TResult;
    },
  } as QueryResult<TData>;
}

export interface ReactiveBoundQuery<TData> {
  readonly result: QueryResult<TData>;
  readonly dispose: () => void;
}

export function createReactiveBoundQuery<TData>(
  entry:
    | ReadEndpoint<any, any, TData>
    | BoundReadEndpoint<any, any, TData, any, any, any, any>,
  getSource: () => EndpointBindingSource<any, any, never>,
  getCache: () => QueryCachePort,
  isDisposed: () => boolean,
): ReactiveBoundQuery<TData> {
  const isBound = entry.kind === "bound-read";
  const endpoint: ReadEndpoint<any, any, TData> = isBound
    ? entry.endpoint
    : entry;

  if (!endpoint || endpoint.kind !== "read") {
    const kind =
      entry && typeof entry === "object"
        ? String((entry as { kind?: unknown }).kind)
        : typeof entry;
    throw new Error(
      `POLYPH511: component queries only accept "read" endpoints, received "${kind}".`,
    );
  }

  const [result, setResult] = createSignal<QueryResult<TData>>(
    createInitialLoadingResult<TData>(),
  );
  const resultListeners = new Set<(next: QueryResult<TData>) => void>();
  let unsubscribe: (() => void) | null = null;
  let currentKey: string | null = null;
  let hasInitialized = false;

  const notify = (nextResult: QueryResult<TData>) => {
    if (isDisposed()) return;
    setResult(() => nextResult);
    for (const fn of resultListeners) {
      fn(nextResult);
    }
  };

  createComputed(() => {
    if (isDisposed()) return;
    const args = isBound ? entry.select(getSource()) : undefined;
    const cache = getCache();

    if (args === null) {
      if (!hasInitialized || currentKey !== null) {
        hasInitialized = true;
        currentKey = null;
        unsubscribe?.();
        unsubscribe = null;
        notify(createIdleResult<TData>());
      }
      return;
    }

    const nextKey = cache.getCacheKey(endpoint, args);
    if (!hasInitialized || currentKey !== nextKey) {
      hasInitialized = true;
      currentKey = nextKey;
      unsubscribe?.();
      unsubscribe = cache.subscribe(endpoint, args, (nextResult) => {
        scheduleUpdate(() => {
          notify(nextResult);
        });
      });
      notify(cache.query(endpoint, args));
    }
  });

  const dispose = () => {
    unsubscribe?.();
    unsubscribe = null;
    resultListeners.clear();
  };

  return {
    result: createReactiveQueryResult(result, resultListeners),
    dispose,
  };
}

function queryFn<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  ...args: [TArgsInput] extends [undefined]
    ? [args?: TArgsInput]
    : [args: TArgsInput]
): QueryResult<TData> {
  const owner = getOwner();
  const registry = owner ? useContext(MountRegistryContext) : undefined;
  const cache = registry?.queryCache ?? getDefaultQueryCache();
  const resolvedArgs = args[0] as TArgsInput;

  if (!owner) {
    return cache.query(endpoint, resolvedArgs);
  }

  const initial = cache.query(endpoint, resolvedArgs);
  const [result, setResult] = createSignal<QueryResult<TData>>(initial);
  const resultListeners = new Set<(next: QueryResult<TData>) => void>();

  const unsubscribe = cache.subscribe(endpoint, resolvedArgs, (nextResult) => {
    scheduleUpdate(() => {
      setResult(() => nextResult);
      for (const fn of resultListeners) {
        fn(nextResult);
      }
    });
  });

  onCleanup(() => {
    unsubscribe();
  });

  return createReactiveQueryResult(result, resultListeners);
}

export const query = Object.assign(queryFn, {
  read: baseQuery.read,
  write: baseQuery.write,
} as const);
