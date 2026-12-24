import {
  SchemaError,
  adaptStandardSchema,
  type AnyStandardSchema,
  type StandardSchemaV1,
} from "@polyph/schema";
import type {
  BoundReadEndpoint,
  EndpointBindingSelector,
  ReadEndpoint,
  ReadEndpointConfig,
  ReadEndpointNoArgsConfig,
} from "../domain/ports";
import { nextEndpointId } from "./endpoint-id";
import { registerApiEndpoint } from "./registry";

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
  const id = nextEndpointId("read");

  const endpoint: ReadEndpoint<
    any,
    any,
    StandardSchemaV1.InferOutput<ReturnsSchema>
  > = {
    kind: "read",
    id,
    ...(config.args ? { args: config.args } : {}),
    returns: config.returns,
    run(rawArgs?: unknown) {
      if (!config.args) {
        return Promise.resolve(
          (config as ReadEndpointNoArgsConfig<ReturnsSchema>).run(),
        ).then((rawResult) => returnsAdapter.parseAsync(rawResult));
      }

      const result = config.args["~standard"].validate(rawArgs);
      if (result && typeof (result as PromiseLike<unknown>).then === "function") {
        return (
          result as Promise<
            StandardSchemaV1.Result<StandardSchemaV1.InferOutput<ArgsSchema>>
          >
        ).then(async (resolved) => {
          if (resolved.issues) {
            throw new SchemaError(resolved.issues);
          }
          const rawResult = await (
            config as ReadEndpointConfig<ArgsSchema, ReturnsSchema>
          ).run(resolved.value);
          return returnsAdapter.parseAsync(rawResult);
        });
      }
      const syncResult = result as StandardSchemaV1.Result<
        StandardSchemaV1.InferOutput<ArgsSchema>
      >;
      if (syncResult.issues) {
        throw new SchemaError(syncResult.issues);
      }
      return Promise.resolve(
        (config as ReadEndpointConfig<ArgsSchema, ReturnsSchema>).run(
          syncResult.value,
        ),
      ).then((rawResult) => returnsAdapter.parseAsync(rawResult));
    },
    from<TProps = any, TCtx = any, TEvent = any, TResult = any>(
      selector: EndpointBindingSelector<TProps, TCtx, TEvent, TResult>,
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
      };
    },
  };

  registerApiEndpoint(endpoint);
  return endpoint;
}
