import {
  createMemo,
  createSignal,
  getOwner,
  onCleanup,
  untrack,
} from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import {
  getDefaultQueryCache,
  query as baseQuery,
  type QueryMatchHandlers,
  type QueryResult,
  type ReadEndpoint,
} from "@polyph/query";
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

function createInitialLoadingResult<TData>(): QueryResult<TData> {
  return {
    status: "loading",
    data: undefined,
    error: undefined,
    retry: () => {},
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

export interface BoundQuery<TArgsInput, TData> {
  readonly trigger: (args: TArgsInput) => Promise<TData>;
  readonly result: QueryResult<TData>;
  readonly dispose: () => void;
}

export function createBoundQuery<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  isDisposed: () => boolean,
): BoundQuery<TArgsInput, TData> {
  const [result, setResult] = createSignal<QueryResult<TData>>(
    createInitialLoadingResult<TData>(),
  );
  const resultListeners = new Set<(next: QueryResult<TData>) => void>();
  let unsubscribe: (() => void) | null = null;

  const notify = (nextResult: QueryResult<TData>) => {
    if (isDisposed()) return;
    setResult(() => nextResult);
    for (const fn of resultListeners) {
      fn(nextResult);
    }
  };

  const trigger = (args: TArgsInput): Promise<TData> => {
    const cache = getDefaultQueryCache();
    unsubscribe?.();
    unsubscribe = cache.subscribe(endpoint, args, (nextResult) => {
      scheduleUpdate(() => {
        notify(nextResult);
      });
    });
    notify(cache.query(endpoint, args));
    return cache.fetchQuery(endpoint, args);
  };

  const dispose = () => {
    unsubscribe?.();
    unsubscribe = null;
    resultListeners.clear();
  };

  return {
    trigger,
    result: createReactiveQueryResult(result, resultListeners),
    dispose,
  };
}

function queryFn<TArgsInput, TArgsOutput, TData>(
  endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
  args: TArgsInput,
): QueryResult<TData> {
  const cache = getDefaultQueryCache();
  const owner = getOwner();

  if (!owner) {
    return cache.query(endpoint, args);
  }

  const initial = cache.query(endpoint, args);
  const [result, setResult] = createSignal<QueryResult<TData>>(initial);
  const resultListeners = new Set<(next: QueryResult<TData>) => void>();

  const unsubscribe = cache.subscribe(endpoint, args, (nextResult) => {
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
