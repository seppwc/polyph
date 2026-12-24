export type QueryStatus = "idle" | "loading" | "error" | "ready";

export interface QueryMatchHandlers<TData, TResult> {
  readonly idle?: () => TResult;
  readonly loading: () => TResult;
  readonly error: (error: Error, retry: () => void) => TResult;
  readonly ready: (data: TData) => TResult;
}

export type QueryResult<TData> =
  | {
      readonly status: "idle";
      readonly data: undefined;
      readonly error: null;
      readonly retry: () => void;
      readonly refetch: () => void;
      match<TResult>(handlers: QueryMatchHandlers<TData, TResult>): TResult;
    }
  | {
      readonly status: "loading";
      readonly data: undefined;
      readonly error: null;
      readonly retry: () => void;
      readonly refetch: () => void;
      match<TResult>(handlers: QueryMatchHandlers<TData, TResult>): TResult;
    }
  | {
      readonly status: "error";
      readonly data: undefined;
      readonly error: Error;
      readonly retry: () => void;
      readonly refetch: () => void;
      match<TResult>(handlers: QueryMatchHandlers<TData, TResult>): TResult;
    }
  | {
      readonly status: "ready";
      readonly data: TData;
      readonly error: null;
      readonly retry: () => void;
      readonly refetch: () => void;
      match<TResult>(handlers: QueryMatchHandlers<TData, TResult>): TResult;
    };

export const POLYPH510 = "POLYPH510";

export function normalizeError(err: unknown): Error {
  if (err instanceof Error) {
    return err;
  }
  return new Error(typeof err === "string" ? err : String(err));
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
      `${POLYPH510}: .match() requires exhaustive { loading, error, ready } handlers.`,
    );
  }
}

export function createQueryResult<TData>(
  state:
    | { readonly status: "idle" }
    | { readonly status: "loading" }
    | { readonly status: "error"; readonly error: Error }
    | { readonly status: "ready"; readonly data: TData },
  retry: () => void,
  refetch: () => void = retry,
): QueryResult<TData> {
  const match = <TResult>(
    handlers: QueryMatchHandlers<TData, TResult>,
  ): TResult => {
    assertExhaustiveHandlers(handlers);
    switch (state.status) {
      case "idle":
        return handlers.idle ? handlers.idle() : (undefined as TResult);
      case "loading":
        return handlers.loading();
      case "error":
        return handlers.error(state.error, retry);
      case "ready":
        return handlers.ready(state.data);
    }
  };

  switch (state.status) {
    case "idle":
      return {
        status: "idle",
        data: undefined,
        error: null,
        retry,
        refetch,
        match,
      };
    case "loading":
      return {
        status: "loading",
        data: undefined,
        error: null,
        retry,
        refetch,
        match,
      };
    case "error":
      return {
        status: "error",
        data: undefined,
        error: state.error,
        retry,
        refetch,
        match,
      };
    case "ready":
      return {
        status: "ready",
        data: state.data,
        error: null,
        retry,
        refetch,
        match,
      };
  }
}
