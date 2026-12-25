import * as ts from "typescript";
import { getDiagnosticDocRef } from "../../core/diagnostic-catalog";
import type { CollectedRouteTable } from "../route-ast";
import type {
  PolyphDiagnostic,
  PolyphDiagnosticCode,
  PolyphDiagnosticFix,
  PolyphDiagnosticSeverity,
  PolyphDiagnosticSpan,
} from "../../core/types";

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
  readonly routeTables: ReadonlyArray<CollectedRouteTable>;
  isLocalReadEndpoint(name: string): boolean;
  isLocalWriteEndpoint(name: string): boolean;
  isLocalQueryVar(name: string): boolean;
  report(node: ts.Node, spec: DiagnosticSpec): void;
}

export interface DiagnosticRule {
  readonly id: string;
  visit(node: ts.Node, ctx: DiagnosticContext): void;
}

export function createSpanFromOffsets(
  sourceFile: ts.SourceFile,
  start: number,
  end: number,
): PolyphDiagnosticSpan {
  const safeStart = Math.max(0, Math.min(start, sourceFile.text.length));
  const safeEnd = Math.max(safeStart, Math.min(end, sourceFile.text.length));
  const { line, character } = sourceFile.getLineAndCharacterOfPosition(safeStart);
  return {
    start: safeStart,
    end: safeEnd,
    line: line + 1,
    column: character + 1,
  };
}

export function createSpan(
  sourceFile: ts.SourceFile,
  node: ts.Node,
): PolyphDiagnosticSpan {
  return createSpanFromOffsets(
    sourceFile,
    node.getStart(sourceFile),
    node.getEnd(),
  );
}

export function createDiagnostic(
  sourceFile: ts.SourceFile,
  node: ts.Node,
  spec: DiagnosticSpec,
): PolyphDiagnostic {
  return {
    code: spec.code,
    severity: spec.severity,
    file: sourceFile.fileName,
    span: createSpan(sourceFile, node),
    message: spec.message,
    why: spec.why,
    ...(spec.fix ? { fix: spec.fix } : {}),
    docRef: spec.docRef ?? getDiagnosticDocRef(spec.code),
  };
}
