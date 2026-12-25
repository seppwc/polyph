import type { ExampleEndpoint, ExampleMock, ExampleMockValue } from "polyph";

/** Mocked responses by endpoint. */
export type ResolvedMocks = ReadonlyMap<ExampleEndpoint, ExampleMockValue>;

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

  /** Accepts `[mock(endpoint, value)]` or a Map keyed by endpoint. */
  validate(mocks: unknown): ResolvedMocks {
    if (mocks === undefined) {
      return new Map();
    }
    const entries = this.toEntries(mocks);
    for (const [key] of entries) {
      if (typeof key === "string" || !this.isEndpointObject(key)) {
        throw new MockValidationError(
          "POLYPH550",
          `Invalid mock key ${typeof key === "string" ? `"${key}"` : String(key)}: mocks must refer to query endpoints, never raw strings.`,
          { expected: "query.read | query.write", actual: key },
        );
      }
    }
    return new Map(entries as Array<[ExampleEndpoint, ExampleMockValue]>);
  }

  private toEntries(mocks: unknown): Array<[unknown, unknown]> {
    if (mocks instanceof Map) return Array.from(mocks);
    if (Array.isArray(mocks)) {
      return mocks.map((entry: Partial<ExampleMock> | null) => [
        entry?.endpoint,
        entry?.value,
      ]);
    }
    throw new MockValidationError(
      "POLYPH550",
      'Example "mocks" must be a list of mock(endpoint, value).',
      { expected: "[mock(endpoint, value)]", actual: typeof mocks },
    );
  }
}

const defaultMockPolicy = new MockPolicy();

export function validateExampleMocks(mocks: unknown): ResolvedMocks {
  return defaultMockPolicy.validate(mocks);
}
