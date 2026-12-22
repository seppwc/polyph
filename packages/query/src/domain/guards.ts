import type { ReadEndpoint } from "./ports";

export const POLYPH511 = "POLYPH511";

export function assertReadEndpoint(
  endpoint: unknown,
): asserts endpoint is ReadEndpoint<any, any, any> {
  if (
    !endpoint ||
    typeof endpoint !== "object" ||
    (endpoint as { kind?: unknown }).kind !== "read"
  ) {
    const kind =
      endpoint && typeof endpoint === "object"
        ? String((endpoint as { kind?: unknown }).kind)
        : typeof endpoint;
    throw new Error(
      `${POLYPH511}: query() requires a "read" endpoint defined with defineApi.read(), received "${kind}".`,
    );
  }
}
