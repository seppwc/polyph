import {
  SchemaError,
  adaptStandardSchema,
  type AnyStandardSchema,
  type StandardSchemaV1,
} from "@polyph/schema";

export type QueryStatus = "loading" | "error" | "ready";

export interface QueryMatchHandlers<TData, TResult> {
  readonly loading: () => TResult;
  readonly error: (error: Error, retry: () => void) => TResult;
  readonly ready: (data: TData) => TResult;
}

export type QueryResult<TData> =
  | {
      readonly status: "loading";
      readonly data: undefined;
      readonly error: null;
      readonly retry: () => void;
      match<TResult>(handlers: QueryMatchHandlers<TData, TResult>): TResult;
    }
  | {
      readonly status: "error";
      readonly data: undefined;
      readonly error: Error;
      readonly retry: () => void;
      match<TResult>(handlers: QueryMatchHandlers<TData, TResult>): TResult;
    }
  | {
      readonly status: "ready";
      readonly data: TData;
      readonly error: null;
      readonly retry: () => void;
      match<TResult>(handlers: QueryMatchHandlers<TData, TResult>): TResult;
    };

export interface ReadEndpointConfig<
  ArgsSchema extends AnyStandardSchema,
  ReturnsSchema extends AnyStandardSchema,
> {
  readonly args: ArgsSchema;
  readonly returns: ReturnsSchema;
  readonly run: (
    args: StandardSchemaV1.InferOutput<ArgsSchema>,
  ) =>
    | Promise<StandardSchemaV1.InferOutput<ReturnsSchema>>
    | StandardSchemaV1.InferOutput<ReturnsSchema>;
}

export interface ReadEndpoint<
  TArgsInput = any,
  TArgsOutput = any,
  TData = any,
> {
  readonly kind: "read";
  readonly id: string;
  readonly args: StandardSchemaV1<TArgsInput, TArgsOutput>;
  readonly returns: StandardSchemaV1<any, TData>;
  run(args: TArgsInput): Promise<TData>;
}

export type InvalidationTarget<WriteArgs = any> =
  | ReadEndpoint<any, any, any>
  | {
      readonly query: ReadEndpoint<any, any, any>;
      readonly args:
        | Record<string, unknown>
        | ((writeArgs: WriteArgs) => Record<string, unknown>);
    };

export interface OptimisticConfig<
  WriteArgs,
  QueryArgsInput = any,
  _QueryArgsOutput = any,
  QueryData = any,
> {
  readonly query: ReadEndpoint<QueryArgsInput, _QueryArgsOutput, QueryData>;
  readonly args: QueryArgsInput | ((writeArgs: WriteArgs) => QueryArgsInput);
  readonly apply: (currentData: QueryData, writeArgs: WriteArgs) => QueryData;
}

export interface WriteEndpointConfig<
  ArgsSchema extends AnyStandardSchema,
  ReturnsSchema extends AnyStandardSchema,
  OptQueryArgsInput = any,
  OptQueryArgsOutput = any,
  OptQueryData = any,
> {
  readonly args: ArgsSchema;
  readonly returns: ReturnsSchema;
  readonly invalidates?: ReadonlyArray<
    InvalidationTarget<StandardSchemaV1.InferOutput<ArgsSchema>>
  >;
  readonly optimistic?: OptimisticConfig<
    StandardSchemaV1.InferOutput<ArgsSchema>,
    OptQueryArgsInput,
    OptQueryArgsOutput,
    OptQueryData
  >;
  readonly run: (
    args: StandardSchemaV1.InferOutput<ArgsSchema>,
  ) =>
    | Promise<StandardSchemaV1.InferOutput<ReturnsSchema>>
    | StandardSchemaV1.InferOutput<ReturnsSchema>;
}

export interface WriteRunOptions {
  readonly cache?: QueryCachePort;
}

export interface WriteEndpoint<
  TArgsInput = any,
  TArgsOutput = any,
  TData = any,
> {
  readonly kind: "write";
  readonly id: string;
  readonly args: StandardSchemaV1<TArgsInput, TArgsOutput>;
  readonly returns: StandardSchemaV1<any, TData>;
  readonly invalidates?: ReadonlyArray<InvalidationTarget<TArgsOutput>>;
  readonly optimistic?: OptimisticConfig<TArgsOutput, any, any, any>;
  run(args: TArgsInput, options?: WriteRunOptions): Promise<TData>;
}

export interface QueryCachePort {
  query<TArgsInput, TArgsOutput, TData>(
    endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
    args: TArgsInput,
  ): QueryResult<TData>;
  fetchQuery<TArgsInput, TArgsOutput, TData>(
    endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
    args: TArgsInput,
  ): Promise<TData>;
  subscribe<TArgsInput, TArgsOutput, TData>(
    endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
    args: TArgsInput,
    listener: (result: QueryResult<TData>) => void,
  ): () => void;
  invalidate<TArgsInput, TArgsOutput, TData>(
    endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
    args?: TArgsInput,
  ): Promise<void>;
  getQueryData<TArgsInput, TArgsOutput, TData>(
    endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
    args: TArgsInput,
  ): TData | undefined;
  setQueryData<TArgsInput, TArgsOutput, TData>(
    endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
    args: TArgsInput,
    updater: TData | undefined | ((prev: TData | undefined) => TData | undefined),
  ): TData | undefined;
  cancelQueries<TArgsInput, TArgsOutput, TData>(
    endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
    args?: TArgsInput,
  ): Promise<void>;
  getCacheKey<TArgsInput, TArgsOutput, TData>(
    endpoint: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
    args: TArgsInput,
  ): string;
  clear(): void;
}

let endpointCounter = 0;

function nextEndpointId(kind: "read" | "write"): string {
  endpointCounter += 1;
  return `polyph:${kind}:${endpointCounter}`;
}

let defaultCacheResolver: (() => QueryCachePort) | null = null;

export function registerDefaultQueryCacheResolver(
  resolver: () => QueryCachePort,
): void {
  defaultCacheResolver = resolver;
}

function resolveCache(options?: WriteRunOptions): QueryCachePort | undefined {
  if (options?.cache) {
    return options.cache;
  }
  return defaultCacheResolver ? defaultCacheResolver() : undefined;
}

function read<
  ArgsSchema extends AnyStandardSchema,
  ReturnsSchema extends AnyStandardSchema,
>(
  config: ReadEndpointConfig<ArgsSchema, ReturnsSchema>,
): ReadEndpoint<
  StandardSchemaV1.InferInput<ArgsSchema>,
  StandardSchemaV1.InferOutput<ArgsSchema>,
  StandardSchemaV1.InferOutput<ReturnsSchema>
> {
  const returnsAdapter = adaptStandardSchema(config.returns);
  const id = nextEndpointId("read");

  return {
    kind: "read",
    id,
    args: config.args,
    returns: config.returns,
    run(rawArgs) {
      const result = config.args["~standard"].validate(rawArgs);
      if (result && typeof (result as PromiseLike<unknown>).then === "function") {
        return (result as Promise<StandardSchemaV1.Result<StandardSchemaV1.InferOutput<ArgsSchema>>>).then(
          async (resolved) => {
            if (resolved.issues) {
              throw new SchemaError(resolved.issues);
            }
            const rawResult = await config.run(resolved.value);
            return returnsAdapter.parseAsync(rawResult);
          },
        );
      }
      const syncResult = result as StandardSchemaV1.Result<
        StandardSchemaV1.InferOutput<ArgsSchema>
      >;
      if (syncResult.issues) {
        throw new SchemaError(syncResult.issues);
      }
      return Promise.resolve(config.run(syncResult.value)).then((rawResult) =>
        returnsAdapter.parseAsync(rawResult),
      );
    },
  };
}

class OptimisticTransaction<WriteArgs> {
  private rollbackFn: (() => void) | undefined;

  async begin<QueryArgsInput, QueryArgsOutput, QueryData>(
    cache: QueryCachePort,
    opt: OptimisticConfig<WriteArgs, QueryArgsInput, QueryArgsOutput, QueryData>,
    validatedArgs: WriteArgs,
  ): Promise<void> {
    const targetArgs =
      typeof opt.args === "function"
        ? (opt.args as (writeArgs: WriteArgs) => QueryArgsInput)(validatedArgs)
        : opt.args;

    await cache.cancelQueries(opt.query, targetArgs);
    const previousData = cache.getQueryData(opt.query, targetArgs);

    if (previousData !== undefined) {
      const nextData = opt.apply(previousData, validatedArgs);
      cache.setQueryData(opt.query, targetArgs, nextData);
      this.rollbackFn = () => {
        cache.setQueryData(opt.query, targetArgs, previousData);
      };
    }
  }

  rollback(): void {
    this.rollbackFn?.();
  }
}

async function invalidateTargets<WriteArgs>(
  cache: QueryCachePort,
  invalidates: ReadonlyArray<InvalidationTarget<WriteArgs>>,
  validatedArgs: WriteArgs,
): Promise<void> {
  for (const target of invalidates) {
    if ("kind" in target) {
      await cache.invalidate(target);
    } else {
      const targetArgs =
        typeof target.args === "function"
          ? target.args(validatedArgs)
          : target.args;
      await cache.invalidate(target.query, targetArgs);
    }
  }
}

function write<
  ArgsSchema extends AnyStandardSchema,
  ReturnsSchema extends AnyStandardSchema,
  OptQueryArgsInput = never,
  OptQueryArgsOutput = never,
  OptQueryData = never,
>(
  config: WriteEndpointConfig<
    ArgsSchema,
    ReturnsSchema,
    OptQueryArgsInput,
    OptQueryArgsOutput,
    OptQueryData
  >,
): WriteEndpoint<
  StandardSchemaV1.InferInput<ArgsSchema>,
  StandardSchemaV1.InferOutput<ArgsSchema>,
  StandardSchemaV1.InferOutput<ReturnsSchema>
> {
  type WriteArgs = StandardSchemaV1.InferOutput<ArgsSchema>;
  const argsAdapter = adaptStandardSchema(config.args);
  const returnsAdapter = adaptStandardSchema(config.returns);
  const id = nextEndpointId("write");

  return {
    kind: "write",
    id,
    args: config.args,
    returns: config.returns,
    invalidates: config.invalidates,
    optimistic: config.optimistic,
    async run(rawArgs, options) {
      const validatedArgs = await argsAdapter.parseAsync(rawArgs);
      const cache = resolveCache(options);
      const tx = new OptimisticTransaction<WriteArgs>();

      if (cache && config.optimistic) {
        await tx.begin(cache, config.optimistic, validatedArgs);
      }

      let result: StandardSchemaV1.InferOutput<ReturnsSchema>;
      try {
        const rawResult = await config.run(validatedArgs);
        result = await returnsAdapter.parseAsync(rawResult);
      } catch (err) {
        tx.rollback();
        throw err;
      }

      if (cache && config.invalidates) {
        await invalidateTargets(cache, config.invalidates, validatedArgs);
      }

      return result;
    },
  };
}

export const defineApi = {
  read,
  write,
} as const;
