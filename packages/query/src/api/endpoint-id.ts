let endpointCounter = 0;

/**
 * Returns the configured id, or generates one from definition order. Generated
 * ids can change when modules load in a different order.
 */
export function resolveEndpointId(
  kind: "read" | "write",
  configuredId: string | undefined,
): string {
  if (configuredId !== undefined) {
    return configuredId;
  }
  endpointCounter += 1;
  return `polyph:${kind}:${endpointCounter}`;
}
