import type { AnyStandardSchema, StandardSchemaV1 } from "@polyph/schema";
import type { QueryResult } from "./query-result";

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

export interface QueryCacheSnapshotEntry {
  readonly key: string;
  readonly endpoint: string;
  readonly args: unknown;
  readonly status: "loading" | "error" | "ready";
  readonly data?: unknown;
  readonly error?: string;
}

export type QueryCacheEventType =
  | "query:fetch"
  | "query:ready"
  | "query:error"
  | "query:invalidate"
  | "query:set"
  | "query:optimistic:apply"
  | "query:optimistic:rollback";

export interface QueryCacheEvent {
  readonly type: QueryCacheEventType;
  readonly endpoint: string;
  readonly key?: string;
  readonly args?: unknown;
  readonly data?: unknown;
  readonly error?: string;
  readonly timestamp: number;
}

export type QueryCacheRestoreState =
  | { readonly status: "ready"; readonly data: unknown }
  | { readonly status: "error"; readonly error: string };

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
  getSnapshot?(): Record<string, QueryCacheSnapshotEntry>;
  subscribeEvents?(listener: (event: QueryCacheEvent) => void): () => void;
  emitEvent?(event: QueryCacheEvent): void;
  restoreEntry?(
    endpointId: string,
    args: unknown,
    state: QueryCacheRestoreState,
  ): void;
  clear(): void;
}
