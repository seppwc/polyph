import type { AnyStandardSchema } from "@polyph/schema";
import { getDefaultQueryCache } from "../cache/default-cache";
import type { ReadEndpoint, WriteEndpoint } from "../domain/ports";

export interface ApiSchemaSummary {
  readonly id: string;
  readonly kind: "read" | "write";
  readonly args: unknown;
  readonly returns: unknown;
  readonly invalidates?: ReadonlyArray<string>;
  readonly hasOptimistic?: boolean;
}

const registeredEndpoints = new Map<
  string,
  ReadEndpoint<any, any, any> | WriteEndpoint<any, any, any>
>();

function serializeSchema(schema: AnyStandardSchema): unknown {
  const maybeAst = (schema as { readonly ast?: unknown }).ast;
  if (maybeAst !== undefined) {
    return maybeAst;
  }
  return {
    vendor: schema["~standard"]?.vendor ?? "unknown",
  };
}

/** Lists the endpoint and makes sure there is a cache for it. */
export function registerApiEndpoint(
  endpoint: ReadEndpoint<any, any, any> | WriteEndpoint<any, any, any>,
): void {
  registeredEndpoints.set(endpoint.id, endpoint);
  getDefaultQueryCache();
}

export function getRegisteredApiSchemas(): ReadonlyArray<ApiSchemaSummary> {
  const result: ApiSchemaSummary[] = [];
  for (const ep of registeredEndpoints.values()) {
    if (ep.kind === "read") {
      result.push({
        id: ep.id,
        kind: "read",
        args: ep.args ? serializeSchema(ep.args as AnyStandardSchema) : undefined,
        returns: serializeSchema(ep.returns as AnyStandardSchema),
      });
    } else {
      const invalidates = ep.invalidates?.map((target) =>
        "kind" in target ? target.id : target.query.id,
      );
      result.push({
        id: ep.id,
        kind: "write",
        args: ep.args ? serializeSchema(ep.args as AnyStandardSchema) : undefined,
        returns: serializeSchema(ep.returns as AnyStandardSchema),
        ...(invalidates && invalidates.length > 0 ? { invalidates } : {}),
        ...(ep.optimistic ? { hasOptimistic: true } : {}),
      });
    }
  }
  return result;
}
