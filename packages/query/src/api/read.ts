import {
  SchemaError,
  adaptStandardSchema,
  type AnyStandardSchema,
  type StandardSchemaV1,
} from "@polyph/schema";
import type { ReadEndpoint, ReadEndpointConfig } from "../domain/ports";
import { nextEndpointId } from "./endpoint-id";
import { registerApiEndpoint } from "./registry";

export function read<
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

  const endpoint: ReadEndpoint<
    StandardSchemaV1.InferInput<ArgsSchema>,
    StandardSchemaV1.InferOutput<ArgsSchema>,
    StandardSchemaV1.InferOutput<ReturnsSchema>
  > = {
    kind: "read",
    id,
    args: config.args,
    returns: config.returns,
    run(rawArgs) {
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
          const rawResult = await config.run(resolved.value);
          return returnsAdapter.parseAsync(rawResult);
        });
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

  registerApiEndpoint(endpoint);
  return endpoint;
}
