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
  | "POLYPH510"
  | "POLYPH511"
  | "POLYPH540"
  | "POLYPH550"
  | "POLYPH560"
  | "POLYPH610"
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

export interface PolyphDiagnosticFix {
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
