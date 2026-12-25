import type { PolyphDiagnostic } from "./types";

export interface FormatDiagnosticOptions {
  readonly sourceText?: string;
  readonly sourceByFile?: Readonly<Record<string, string>>;
}

function getSourceSnippet(
  diagnostic: PolyphDiagnostic,
  sourceText: string,
): string[] {
  const lines = sourceText.split(/\r?\n/);
  const lineIndex = diagnostic.span.line - 1;
  const lineText = lines[lineIndex];
  if (lineText === undefined) return [];

  const lineNumStr = String(diagnostic.span.line);
  const gutterPad = " ".repeat(lineNumStr.length);
  const colOffset = Math.max(0, diagnostic.span.column - 1);
  const spanLen = Math.max(1, diagnostic.span.end - diagnostic.span.start);
  const maxCaretLen = Math.max(1, lineText.length - colOffset);
  const caretLen = Math.min(spanLen, maxCaretLen);

  return [
    `  ${gutterPad} |`,
    `  ${lineNumStr} | ${lineText}`,
    `  ${gutterPad} | ${" ".repeat(colOffset)}${"^".repeat(caretLen)}`,
  ];
}

export function formatDiagnostic(
  diagnostic: PolyphDiagnostic,
  options?: FormatDiagnosticOptions,
): string {
  const { file, span, severity, code, message, why, fix, docRef } = diagnostic;
  const lines = [
    `${file}:${span.line}:${span.column} - ${severity} ${code}: ${message}`,
  ];

  const sourceText =
    options?.sourceText ?? options?.sourceByFile?.[file];
  if (sourceText !== undefined) {
    lines.push(...getSourceSnippet(diagnostic, sourceText));
  }

  lines.push(`  why: ${why}`);
  if (fix) {
    const label = fix.kind === "safe" ? "fix (safe)" : "fix";
    lines.push(`  ${label}: ${fix.description} (${fix.replacement})`);
  }
  lines.push(`  doc: ${docRef}`);
  return lines.join("\n");
}

export function formatDiagnostics(
  diagnostics: ReadonlyArray<PolyphDiagnostic>,
  options?: FormatDiagnosticOptions,
): string {
  return diagnostics
    .map((diagnostic) => formatDiagnostic(diagnostic, options))
    .join("\n\n");
}

export function formatDiagnosticsJson(
  diagnostics: ReadonlyArray<PolyphDiagnostic>,
  pretty = true,
): string {
  return pretty
    ? JSON.stringify(diagnostics, null, 2)
    : JSON.stringify(diagnostics);
}
