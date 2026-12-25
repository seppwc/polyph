import type { InvokeEndpointRunner } from "@polyph/machine";
import type {
  QueryCachePort,
  ReadEndpoint,
  WriteEndpoint,
} from "@polyph/query";

/**
 * Runs `invoke.run` endpoints through the query cache. Leaving the invoking
 * state ignores the result but does not cancel the request, because other
 * components may be waiting for the same cached query.
 */
export function createEndpointRunner(
  getCache: () => QueryCachePort,
): InvokeEndpointRunner<any, any> {
  const run = (
    endpoint: ReadEndpoint<any, any, any> | WriteEndpoint<any, any, any>,
    args: unknown,
  ): Promise<unknown> => {
    const cache = getCache();
    return endpoint.kind === "read"
      ? cache.fetchQuery(endpoint, args)
      : endpoint.run(args, { cache });
  };

  return (target, source) => {
    if (target.kind !== "bound-read" && target.kind !== "bound-write") {
      return {
        promise: run(
          target as ReadEndpoint<any, any, any> | WriteEndpoint<any, any, any>,
          undefined,
        ),
      };
    }
    const args = target.select(source);
    if (args === null) {
      throw new Error("POLYPH512: null is not allowed in invoke.run.");
    }
    return {
      promise: run(
        target.endpoint as
          | ReadEndpoint<any, any, any>
          | WriteEndpoint<any, any, any>,
        args,
      ),
    };
  };
}
