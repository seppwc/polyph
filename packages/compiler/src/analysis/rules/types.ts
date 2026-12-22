import * as ts from "typescript";
import type {
  PolyphDiagnostic,
  PolyphDiagnosticCode,
  PolyphDiagnosticFix,
  PolyphDiagnosticSeverity,
} from "../../core/types";

export const DOC_BASE =
  "https://github.com/seppwc/polyph/blob/main/docs/spec/mvp.md";

export interface DiagnosticSpec {
  readonly code: PolyphDiagnosticCode;
  readonly severity: PolyphDiagnosticSeverity;
  readonly message: string;
  readonly why: string;
  readonly fix?: PolyphDiagnosticFix;
  readonly docRef?: string;
}

export interface DiagnosticContext {
  readonly sourceFile: ts.SourceFile;
  readonly typeChecker: ts.TypeChecker;
  isLocalWriteEndpoint(name: string): boolean;
  isLocalQueryVar(name: string): boolean;
  report(node: ts.Node, spec: DiagnosticSpec): void;
}

export interface DiagnosticRule {
  readonly id: string;
  visit(node: ts.Node, ctx: DiagnosticContext): void;
}

export function createDiagnostic(
  sourceFile: ts.SourceFile,
  node: ts.Node,
  spec: DiagnosticSpec,
): PolyphDiagnostic {
  const start = node.getStart(sourceFile);
  const end = node.getEnd();
  const { line, character } = sourceFile.getLineAndCharacterOfPosition(start);

  return {
    code: spec.code,
    severity: spec.severity,
    file: sourceFile.fileName,
    span: {
      start,
      end,
      line: line + 1,
      column: character + 1,
    },
    message: spec.message,
    why: spec.why,
    ...(spec.fix ? { fix: spec.fix } : {}),
    docRef: spec.docRef ?? `${DOC_BASE}#9-compiler-diagnostics-polyphxxx`,
  };
}
