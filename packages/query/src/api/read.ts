import {
  SchemaError,
  adaptStandardSchema,
  type AnyStandardSchema,
  type StandardSchemaV1,
} from "@polyph/schema";
import type {
  BoundReadEndpoint,
  EndpointBindingSelector,
  ReadBindingOptions,
  ReadEndpoint,
  ReadEndpointConfig,
  ReadEndpointNoArgsConfig,
} from "../domain/ports";
import { resolveEndpointId } from "./endpoint-id";
import { registerApiEndpoint } from "./registry";

function isPromiseLike<Value>(
  value: Value | PromiseLike<Value>,
): value is PromiseLike<Value> {
  return typeof (value as PromiseLike<Value> | null)?.then === "function";
}

export function read<ReturnsSchema extends AnyStandardSchema>(
  config: ReadEndpointNoArgsConfig<ReturnsSchema>,
): ReadEndpoint<undefined, undefined, StandardSchemaV1.InferOutput<ReturnsSchema>>;

export function read<
  ArgsSchema extends AnyStandardSchema,
  ReturnsSchema extends AnyStandardSchema,
>(
  config: ReadEndpointConfig<ArgsSchema, ReturnsSchema>,
): ReadEndpoint<
  StandardSchemaV1.InferInput<ArgsSchema>,
  StandardSchemaV1.InferOutput<ArgsSchema>,
  StandardSchemaV1.InferOutput<ReturnsSchema>
>;

export function read<
  ArgsSchema extends AnyStandardSchema,
  ReturnsSchema extends AnyStandardSchema,
>(
  config:
    | ReadEndpointConfig<ArgsSchema, ReturnsSchema>
    | ReadEndpointNoArgsConfig<ReturnsSchema>,
): ReadEndpoint<any, any, StandardSchemaV1.InferOutput<ReturnsSchema>> {
  const returnsAdapter = adaptStandardSchema(config.returns);
  const id = resolveEndpointId("read", config.id);

  const runParsed = async (
    parsedArgs: StandardSchemaV1.InferOutput<ArgsSchema> | undefined,
  ): Promise<StandardSchemaV1.InferOutput<ReturnsSchema>> => {
    const rawResult = await (config.args
      ? (config as ReadEndpointConfig<ArgsSchema, ReturnsSchema>).run(
          parsedArgs as StandardSchemaV1.InferOutput<ArgsSchema>,
        )
      : (config as ReadEndpointNoArgsConfig<ReturnsSchema>).run());
    return returnsAdapter.parseAsync(rawResult);
  };

  const runResolved = (
    result: StandardSchemaV1.Result<unknown>,
  ): Promise<StandardSchemaV1.InferOutput<ReturnsSchema>> => {
    if (result.issues) {
      throw new SchemaError(result.issues);
    }
    return runParsed(result.value as StandardSchemaV1.InferOutput<ArgsSchema>);
  };

  const endpoint = {
    kind: "read",
    id,
    ...(config.args ? { args: config.args } : {}),
    returns: config.returns,
    run(rawArgs?: unknown) {
      if (!config.args) {
        return runParsed(undefined);
      }
      const result = config.args["~standard"].validate(rawArgs);
      return isPromiseLike(result)
        ? Promise.resolve(result).then((resolved) => runResolved(resolved))
        : runResolved(result);
    },
    runParsed,
    from<TProps = any, TCtx = any, TEvent = any, TResult = any>(
      selector: EndpointBindingSelector<TProps, TCtx, TEvent, TResult>,
      options?: ReadBindingOptions,
    ): BoundReadEndpoint<
      any,
      any,
      StandardSchemaV1.InferOutput<ReturnsSchema>,
      TProps,
      TCtx,
      TEvent,
      TResult
    > {
      return {
        kind: "bound-read",
        endpoint,
        select: selector,
        ...(options ? { options } : {}),
      };
    },
  } as ReadEndpoint<any, any, StandardSchemaV1.InferOutput<ReturnsSchema>>;

  registerApiEndpoint(endpoint);
  return endpoint;
}
