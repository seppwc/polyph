import type { QueryCachePort, QueryResult } from "@polyph/query";
import { createReactiveBoundQuery } from "../mount/query";
import type { InferViewQueries, QueriesMap } from "./component-definition";

export interface BoundQueries<Q extends QueriesMap<any, any>> {
  readonly viewQueries: InferViewQueries<Q>;
  readonly cleanup: () => void;
}

/** Subscribes a component to the endpoints declared in its `queries`. */
export function bindQueries<Q extends QueriesMap<any, any>>(
  queries: Q | undefined,
  getSource: () => { readonly props: unknown; readonly ctx: unknown },
  getCache: () => QueryCachePort,
  isDisposed: () => boolean,
): BoundQueries<Q> {
  const viewQueries: Record<string, QueryResult<any>> = {};
  const disposers: Array<() => void> = [];

  for (const [alias, entry] of Object.entries(queries ?? {})) {
    const bound = createReactiveBoundQuery(
      entry,
      () => ({ ...getSource(), event: undefined as never }),
      getCache,
      isDisposed,
    );
    viewQueries[alias] = bound.result;
    disposers.push(bound.dispose);
  }

  return {
    viewQueries: viewQueries as InferViewQueries<Q>,
    cleanup: () => {
      for (const dispose of disposers) {
        dispose();
      }
    },
  };
}
