import type { ExampleEndpoint, ExampleMocks } from "polyph";

export class MockValidationError extends Error {
  readonly code: string;
  readonly expected?: unknown;
  readonly actual?: unknown;

  constructor(
    code: string,
    message: string,
    details?: { expected?: unknown; actual?: unknown },
  ) {
    super(message);
    this.name = "MockValidationError";
    this.code = code;
    this.expected = details?.expected;
    this.actual = details?.actual;
  }
}

export class MockPolicy {
  private isEndpointObject(value: unknown): value is ExampleEndpoint {
    if (!value || typeof value !== "object") return false;
    const candidate = value as Record<string, unknown>;
    return (
      (candidate.kind === "read" || candidate.kind === "write") &&
      typeof candidate.id === "string" &&
      typeof candidate.run === "function" &&
      candidate.returns !== undefined
    );
  }

  validate(mocks: unknown): ExampleMocks {
    if (mocks === undefined) {
      return new Map();
    }
    if (!(mocks instanceof Map)) {
      throw new MockValidationError(
        "POLYPH550",
        'Example "mocks" must be a Map keyed by defineApi endpoint references, not a plain object or string.',
        { expected: "Map<Endpoint, MockValue>", actual: typeof mocks },
      );
    }
    for (const key of mocks.keys()) {
      if (typeof key === "string" || !this.isEndpointObject(key)) {
        throw new MockValidationError(
          "POLYPH550",
          `Invalid mock key ${typeof key === "string" ? `"${key}"` : String(key)}: mocks must be keyed by defineApi endpoint references, never raw strings.`,
          { expected: "defineApi.read | defineApi.write", actual: key },
        );
      }
    }
    return mocks;
  }
}

const defaultMockPolicy = new MockPolicy();

export function validateExampleMocks(mocks: unknown): ExampleMocks {
  return defaultMockPolicy.validate(mocks);
}
