import type { PolyphDiagnostic, PolyphDiagnosticFix } from "./types";

export interface AppliedFixes {
  readonly code: string;
  readonly appliedCount: number;
}

/** Applies the fixes marked `safe`. An overlapping fix waits for the next run. */
export function applySafeFixes(
  code: string,
  diagnostics: ReadonlyArray<PolyphDiagnostic>,
): AppliedFixes {
  const fixes = diagnostics
    .flatMap(({ fix, span }) =>
      fix?.kind === "safe" ? [{ fix, span: fix.span ?? span }] : [],
    )
    .sort((left, right) => right.span.start - left.span.start);

  let fixed = code;
  let appliedCount = 0;
  let nextStart = code.length;
  for (const { fix, span } of fixes) {
    if (span.end > nextStart) continue;
    fixed = replaceSpan(fixed, span, fix);
    nextStart = span.start;
    appliedCount += 1;
  }
  return { code: fixed, appliedCount };
}

function replaceSpan(
  code: string,
  span: { readonly start: number; readonly end: number },
  fix: PolyphDiagnosticFix,
): string {
  return code.slice(0, span.start) + fix.replacement + code.slice(span.end);
}
