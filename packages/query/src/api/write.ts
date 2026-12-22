import {
  adaptStandardSchema,
  type AnyStandardSchema,
  type StandardSchemaV1,
} from "@polyph/schema";
import { getDefaultQueryCache } from "../cache/default-cache";
import type {
  QueryCachePort,
  WriteEndpoint,
  WriteEndpointConfig,
  WriteRunOptions,
} from "../domain/ports";
import { nextEndpointId } from "./endpoint-id";
import { OptimisticTransaction, invalidateTargets } from "./optimistic";
import { registerApiEndpoint } from "./registry";

function resolveCache(options?: WriteRunOptions): QueryCachePort {
  return options?.cache ?? getDefaultQueryCache();
}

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
> {
  type WriteArgs = StandardSchemaV1.InferOutput<ArgsSchema>;
  const argsAdapter = adaptStandardSchema(config.args);
  const returnsAdapter = adaptStandardSchema(config.returns);
  const id = nextEndpointId("write");

  const endpoint: WriteEndpoint<
    StandardSchemaV1.InferInput<ArgsSchema>,
    StandardSchemaV1.InferOutput<ArgsSchema>,
    StandardSchemaV1.InferOutput<ReturnsSchema>
  > = {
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

      if (config.optimistic) {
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

      if (config.invalidates) {
        await invalidateTargets(cache, config.invalidates, validatedArgs);
      }

      return result;
    },
  };

  registerApiEndpoint(endpoint);
  return endpoint;
}
