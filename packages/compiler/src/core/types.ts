export const POLYPH_FILE_EXTENSION = ".polyph.tsx";

export function isPolyphFile(filePath: string): boolean {
  return filePath.endsWith(POLYPH_FILE_EXTENSION);
}

export type PolyphDiagnosticCode =
  | "POLYPH100"
  | "POLYPH101"
  | "POLYPH310"
  | "POLYPH402"
  | "POLYPH404"
  | "POLYPH405"
  | "POLYPH406"
  | "POLYPH408"
  | "POLYPH410"
  | "POLYPH411"
  | "POLYPH412"
  | "POLYPH413"
  | "POLYPH414"
  | "POLYPH415"
  | "POLYPH420"
  | "POLYPH510"
  | "POLYPH511"
  | "POLYPH520"
  | "POLYPH540"
  | "POLYPH550"
  | "POLYPH560"
  | "POLYPH610"
  | "POLYPH620"
  | "POLYPH710"
  | "POLYPH720"
  | "POLYPH730"
  | (string & {});

export type PolyphDiagnosticSeverity = "error" | "warning";

export interface PolyphDiagnosticSpan {
  readonly start: number;
  readonly end: number;
  readonly line: number;
  readonly column: number;
}

/**
 * `safe` fixes can replace the span (`fix.span`, or the diagnostic's own) as
 * they are, which is what `polyph check --fix` does. `hint` fixes show the
 * shape of the change and need editing.
 */
export type PolyphDiagnosticFixKind = "safe" | "hint";

export interface PolyphDiagnosticFix {
  readonly kind: PolyphDiagnosticFixKind;
  readonly description: string;
  readonly replacement: string;
  readonly span?: PolyphDiagnosticSpan;
  readonly target?: string;
}

export interface PolyphDiagnostic {
  readonly code: PolyphDiagnosticCode;
  readonly severity: PolyphDiagnosticSeverity;
  readonly file: string;
  readonly span: PolyphDiagnosticSpan;
  readonly message: string;
  readonly why: string;
  readonly fix?: PolyphDiagnosticFix;
  readonly docRef: string;
}

export interface RawSourceMap {
  version: number;
  file?: string;
  sources: string[];
  sourcesContent?: (string | null)[];
  names: string[];
  mappings: string;
  sourceRoot?: string;
}

export interface CheckOptions {
  readonly strict?: boolean;
  readonly tsConfigPath?: string;
}

export interface CompileOptions extends CheckOptions {
  readonly domModuleName?: string;
  readonly sourceMap?: boolean;
  readonly failOnError?: boolean;
  /** Leaves component `examples` out of the output. Default `false`. */
  readonly removeExamples?: boolean;
}

export interface CheckResult {
  readonly file: string;
  readonly diagnostics: ReadonlyArray<PolyphDiagnostic>;
}

export interface CompileResult {
  readonly code: string;
  readonly map: RawSourceMap | null;
  readonly diagnostics: ReadonlyArray<PolyphDiagnostic>;
}

export class PolyphCompileError extends Error {
  readonly diagnostics: ReadonlyArray<PolyphDiagnostic>;

  constructor(message: string, diagnostics: ReadonlyArray<PolyphDiagnostic>) {
    super(message);
    this.name = "PolyphCompileError";
    this.diagnostics = diagnostics;
  }
}
