import type { StandardSchemaV1 } from "../standard-schema/spec";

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

export function formatIssuePath(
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
