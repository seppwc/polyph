import { getDiagnosticDocRef } from "../core/diagnostic-catalog";
import type { PolyphDiagnostic } from "../core/types";

export function toTransformDiagnostic(
  err: unknown,
  fileName: string,
): PolyphDiagnostic {
  const errObj = err as {
    message?: string;
    pos?: number;
    loc?: { line?: number; column?: number };
  };
  const start = typeof errObj?.pos === "number" ? errObj.pos : 0;
  const line =
    typeof errObj?.loc?.line === "number" && errObj.loc.line >= 1
      ? errObj.loc.line
      : 1;
  const column =
    typeof errObj?.loc?.column === "number" && errObj.loc.column >= 0
      ? errObj.loc.column + 1
      : 1;
  const message =
    err instanceof Error ? err.message : `Failed to transform ${fileName}`;

  return {
    code: "POLYPH101",
    severity: "error",
    file: fileName,
    span: {
      start,
      end: start,
      line,
      column,
    },
    message,
    why: "Babel JSX-to-DOM codegen failed while transforming this Polyph file.",
    docRef: getDiagnosticDocRef("POLYPH101"),
  };
}
