import type { PolyphDiagnostic } from "./types";

export function formatDiagnostic(diagnostic: PolyphDiagnostic): string {
  const { file, span, severity, code, message, why, fix } = diagnostic;
  const lines = [
    `${file}:${span.line}:${span.column} - ${severity} ${code}: ${message}`,
    `  why: ${why}`,
  ];
  if (fix) {
    lines.push(`  fix: ${fix.description} (${fix.replacement})`);
  }
  return lines.join("\n");
}

export function formatDiagnostics(
  diagnostics: ReadonlyArray<PolyphDiagnostic>,
): string {
  return diagnostics.map(formatDiagnostic).join("\n\n");
}
