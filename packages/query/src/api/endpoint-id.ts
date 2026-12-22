let endpointCounter = 0;

export function nextEndpointId(kind: "read" | "write"): string {
  endpointCounter += 1;
  return `polyph:${kind}:${endpointCounter}`;
}
