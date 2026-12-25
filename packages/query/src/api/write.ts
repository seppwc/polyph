import {
  adaptStandardSchema,
  type AnyStandardSchema,
  type StandardSchemaV1,
} from "@polyph/schema";
import { getDefaultQueryCache } from "../cache/default-cache";
import type {
  BoundWriteEndpoint,
  EndpointBindingSelector,
  QueryCachePort,
  WriteEndpoint,
  WriteEndpointConfig,
  WriteEndpointNoArgsConfig,
  WriteRunOptions,
} from "../domain/ports";
import { resolveEndpointId } from "./endpoint-id";
import { OptimisticTransaction, invalidateTargets } from "./optimistic";
import { registerApiEndpoint } from "./registry";

function resolveCache(options?: WriteRunOptions): QueryCachePort {
  return options?.cache ?? getDefaultQueryCache();
}

export function write<
  ReturnsSchema extends AnyStandardSchema,
  OptQueryArgsInput = never,
  OptQueryArgsOutput = never,
  OptQueryData = never,
>(
  config: WriteEndpointNoArgsConfig<
    ReturnsSchema,
    OptQueryArgsInput,
    OptQueryArgsOutput,
    OptQueryData
  >,
): WriteEndpoint<
  undefined,
  undefined,
  StandardSchemaV1.InferOutput<ReturnsSchema>
>;

export function write<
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
>;

export function write<
  ArgsSchema extends AnyStandardSchema,
  ReturnsSchema extends AnyStandardSchema,
  OptQueryArgsInput = never,
  OptQueryArgsOutput = never,
  OptQueryData = never,
>(
  config:
    | WriteEndpointConfig<
        ArgsSchema,
        ReturnsSchema,
        OptQueryArgsInput,
        OptQueryArgsOutput,
        OptQueryData
      >
    | WriteEndpointNoArgsConfig<
        ReturnsSchema,
        OptQueryArgsInput,
        OptQueryArgsOutput,
        OptQueryData
      >,
): WriteEndpoint<any, any, StandardSchemaV1.InferOutput<ReturnsSchema>> {
  type WriteArgs = StandardSchemaV1.InferOutput<ArgsSchema>;
  const argsAdapter = config.args ? adaptStandardSchema(config.args) : null;
  const returnsAdapter = adaptStandardSchema(config.returns);
  const id = resolveEndpointId("write", config.id);

  type WriteHandler = (args: WriteArgs) => unknown;

  const runWrite = async (
    handler: WriteHandler,
    rawArgs: unknown,
    options?: WriteRunOptions,
  ): Promise<StandardSchemaV1.InferOutput<ReturnsSchema>> => {
    const validatedArgs = argsAdapter
      ? await argsAdapter.parseAsync(rawArgs)
      : (undefined as unknown as WriteArgs);
    const cache = resolveCache(options);
    const transaction = new OptimisticTransaction<WriteArgs>();

    if (config.optimistic) {
      await transaction.begin(cache, config.optimistic as any, validatedArgs);
    }

    let result: StandardSchemaV1.InferOutput<ReturnsSchema>;
    try {
      const rawResult = await (argsAdapter
        ? handler(validatedArgs)
        : (handler as () => unknown)());
      result = await returnsAdapter.parseAsync(rawResult);
    } catch (err) {
      transaction.rollback();
      throw err;
    }
    transaction.commit();

    if (config.invalidates) {
      await invalidateTargets(cache, config.invalidates as any, validatedArgs);
    }

    return result;
  };

  const endpoint = {
    kind: "write",
    id,
    ...(config.args ? { args: config.args } : {}),
    returns: config.returns,
    invalidates: config.invalidates as WriteEndpoint<any, any, any>["invalidates"],
    optimistic: config.optimistic as WriteEndpoint<any, any, any>["optimistic"],
    run: (rawArgs?: unknown, options?: WriteRunOptions) =>
      runWrite(config.run as WriteHandler, rawArgs, options),
    runWith: runWrite,
    from<TProps = any, TCtx = any, TEvent = any, TResult = any>(
      selector: EndpointBindingSelector<TProps, TCtx, TEvent, TResult>,
    ): BoundWriteEndpoint<
      any,
      any,
      StandardSchemaV1.InferOutput<ReturnsSchema>,
      TProps,
      TCtx,
      TEvent,
      TResult
    > {
      return {
        kind: "bound-write",
        endpoint,
        select: selector,
      };
    },
  } as WriteEndpoint<any, any, StandardSchemaV1.InferOutput<ReturnsSchema>>;

  registerApiEndpoint(endpoint);
  return endpoint;
}
