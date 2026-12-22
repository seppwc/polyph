import { createMemo, createSignal, getOwner, onCleanup } from "solid-js";
import {
  getDefaultQueryCache,
  type QueryMatchHandlers,
  type QueryResult,
  type ReadEndpoint,
} from "@polyph/query";
import { scheduleUpdate } from "./scheduler";

export function query<TArgsInput, TArgsOutput, TData>(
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

  const unsubscribe = cache.subscribe(endpoint, args, (nextResult) => {
    scheduleUpdate(() => {
      setResult(() => nextResult);
    });
  });

  onCleanup(() => {
    unsubscribe();
  });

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
    match<TResult>(handlers: QueryMatchHandlers<TData, TResult>): TResult {
      const memoized = createMemo(() => result().match(handlers));
      return memoized as unknown as TResult;
    },
  } as QueryResult<TData>;
}
