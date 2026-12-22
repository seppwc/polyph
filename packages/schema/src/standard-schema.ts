/**
 * Standard Schema v1 specification types and adapter utilities.
 * @see https://standardschema.dev/
 */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly "~standard": StandardSchemaV1.Props<Input, Output>;
}

// eslint-disable-next-line no-redeclare
export namespace StandardSchemaV1 {
  export interface Props<Input = unknown, Output = Input> {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown,
    ) => Result<Output> | Promise<Result<Output>>;
    readonly types?: Types<Input, Output> | undefined;
  }

  export type Result<Output> = SuccessResult<Output> | FailureResult;

  export interface SuccessResult<Output> {
    readonly value: Output;
    readonly issues?: undefined;
  }

  export interface FailureResult {
    readonly issues: ReadonlyArray<Issue>;
  }

  export interface Issue {
    readonly message: string;
    readonly path?: ReadonlyArray<PropertyKey | PathSegment> | undefined;
  }

  export interface PathSegment {
    readonly key: PropertyKey;
  }

  export interface Types<Input = unknown, Output = Input> {
    readonly input: Input;
    readonly output: Output;
  }

  export type InferInput<Schema extends StandardSchemaV1> = NonNullable<
    Schema["~standard"]["types"]
  >["input"];

  export type InferOutput<Schema extends StandardSchemaV1> = NonNullable<
    Schema["~standard"]["types"]
  >["output"];
}

export type AnyStandardSchema = StandardSchemaV1<any, any>;

export type SafeParseResult<Output> =
  | { readonly success: true; readonly data: Output }
  | {
      readonly success: false;
      readonly issues: ReadonlyArray<StandardSchemaV1.Issue>;
    };

export class SchemaError extends Error {
  readonly issues: ReadonlyArray<StandardSchemaV1.Issue>;

  constructor(issues: ReadonlyArray<StandardSchemaV1.Issue>, message?: string) {
    super(message ?? formatIssues(issues));
    this.name = "SchemaError";
    this.issues = issues;
  }
}

function formatIssuePath(
  path: ReadonlyArray<PropertyKey | StandardSchemaV1.PathSegment> | undefined,
): string {
  if (!path || path.length === 0) {
    return "";
  }
  return path
    .map((segment) => {
      const key =
        typeof segment === "object" && segment !== null && "key" in segment
          ? segment.key
          : segment;
      return typeof key === "number" ? `[${key}]` : String(key);
    })
    .join(".");
}

export function formatIssues(
  issues: ReadonlyArray<StandardSchemaV1.Issue>,
): string {
  if (issues.length === 0) {
    return "Validation failed";
  }
  return issues
    .map((issue) => {
      const pathStr = formatIssuePath(issue.path);
      return pathStr ? `${pathStr}: ${issue.message}` : issue.message;
    })
    .join("; ");
}

export function isStandardSchema(value: unknown): value is AnyStandardSchema {
  if (
    value === null ||
    (typeof value !== "object" && typeof value !== "function")
  ) {
    return false;
  }
  if (!("~standard" in value)) {
    return false;
  }
  const std = (value as { "~standard": unknown })["~standard"];
  return (
    std !== null &&
    typeof std === "object" &&
    "version" in std &&
    (std as { version: unknown }).version === 1 &&
    "validate" in std &&
    typeof (std as { validate: unknown }).validate === "function"
  );
}

function isPromiseLike<T>(value: unknown): value is Promise<T> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    "then" in value &&
    typeof (value as { then: unknown }).then === "function"
  );
}

export interface SyncSchemaParsers<Output> {
  safeParse(value: unknown): SafeParseResult<Output>;
  parse(value: unknown): Output;
}

export function createSyncSchemaParsers<Output>(
  validateSync: (value: unknown) => StandardSchemaV1.Result<Output>,
): SyncSchemaParsers<Output> {
  const safeParse = (value: unknown): SafeParseResult<Output> => {
    const result = validateSync(value);
    if (result.issues) {
      return { success: false, issues: result.issues };
    }
    return { success: true, data: result.value };
  };

  const parse = (value: unknown): Output => {
    const res = safeParse(value);
    if (!res.success) {
      throw new SchemaError(res.issues);
    }
    return res.data;
  };

  return { safeParse, parse };
}

export interface AdaptedStandardSchema<Input, Output>
  extends StandardSchemaV1<Input, Output>,
    SyncSchemaParsers<Output> {
  readonly ast: { readonly kind: "external"; readonly vendor: string };
  safeParseAsync(value: unknown): Promise<SafeParseResult<Output>>;
  parseAsync(value: unknown): Promise<Output>;
}

/**
 * Wraps any external Standard Schema v1 validator (e.g. Zod, Valibot, ArkType)
 * into a uniform Polyph validator interface for API and route boundaries.
 */
export function adaptStandardSchema<S extends AnyStandardSchema>(
  schema: S,
): AdaptedStandardSchema<
  StandardSchemaV1.InferInput<S>,
  StandardSchemaV1.InferOutput<S>
> {
  type Input = StandardSchemaV1.InferInput<S>;
  type Output = StandardSchemaV1.InferOutput<S>;

  const std = schema["~standard"];

  const { safeParse, parse } = createSyncSchemaParsers<Output>((value) => {
    const result = std.validate(value);
    if (isPromiseLike(result)) {
      throw new SchemaError(
        [
          {
            message: `Validator "${std.vendor}" returned a Promise; use safeParseAsync/parseAsync instead`,
          },
        ],
        `Validator "${std.vendor}" is asynchronous; use parseAsync or safeParseAsync`,
      );
    }
    return result as StandardSchemaV1.Result<Output>;
  });

  const safeParseAsync = async (
    value: unknown,
  ): Promise<SafeParseResult<Output>> => {
    const result = await std.validate(value);
    if (result.issues) {
      return { success: false, issues: result.issues };
    }
    return { success: true, data: result.value as Output };
  };

  const parseAsync = async (value: unknown): Promise<Output> => {
    const res = await safeParseAsync(value);
    if (!res.success) {
      throw new SchemaError(res.issues);
    }
    return res.data;
  };

  return {
    "~standard": std as StandardSchemaV1.Props<Input, Output>,
    ast: { kind: "external", vendor: std.vendor },
    safeParse,
    parse,
    safeParseAsync,
    parseAsync,
  };
}
