import * as ts from "typescript";
import type { SingleFileAnalysis } from "./program";
import { apiQueryRules } from "./rules/api-query-rules";
import { habitRules } from "./rules/habit-rules";
import { machineRules } from "./rules/machine-rules";
import { routeRules } from "./rules/route-rules";
import {
  createDiagnostic,
  createSpanFromOffsets,
  DOC_BASE,
  type DiagnosticContext,
  type DiagnosticRule,
} from "./rules/types";
import { viewRules } from "./rules/view-rules";
import type { PolyphDiagnostic } from "../core/types";

export const defaultDiagnosticRules: ReadonlyArray<DiagnosticRule> = [
  ...habitRules,
  ...machineRules,
  ...apiQueryRules,
  ...viewRules,
  ...routeRules,
];

function collectLocalBindings(sourceFile: ts.SourceFile): {
  localReadEndpoints: Set<string>;
  localWriteEndpoints: Set<string>;
  localQueryVars: Set<string>;
} {
  const localReadEndpoints = new Set<string>();
  const localWriteEndpoints = new Set<string>();
  const localQueryVars = new Set<string>();

  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      ts.isCallExpression(node.initializer)
    ) {
      const callee = node.initializer.expression;
      if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === "defineApi" &&
        callee.name.text === "read"
      ) {
        localReadEndpoints.add(node.name.text);
      } else if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === "defineApi" &&
        callee.name.text === "write"
      ) {
        localWriteEndpoints.add(node.name.text);
      } else if (ts.isIdentifier(callee) && callee.text === "query") {
        localQueryVars.add(node.name.text);
      }
    }
    ts.forEachChild(node, visit);
  };

  ts.forEachChild(sourceFile, visit);
  return { localReadEndpoints, localWriteEndpoints, localQueryVars };
}

export function collectDiagnostics(
  analysis: SingleFileAnalysis,
  rules: ReadonlyArray<DiagnosticRule> = defaultDiagnosticRules,
): PolyphDiagnostic[] {
  const { program, sourceFile, typeChecker } = analysis;
  const diagnostics: PolyphDiagnostic[] = [];

  for (const syntactic of program.getSyntacticDiagnostics(sourceFile)) {
    const start = syntactic.start ?? 0;
    const end = start + (syntactic.length ?? 0);
    diagnostics.push({
      code: "POLYPH100",
      severity: "error",
      file: sourceFile.fileName,
      span: createSpanFromOffsets(sourceFile, start, end),
      message: ts.flattenDiagnosticMessageText(syntactic.messageText, "\n"),
      why: "The file contains invalid TypeScript/TSX syntax and cannot be analyzed or compiled.",
      docRef: `${DOC_BASE}#9-compiler-diagnostics-polyphxxx`,
    });
  }

  const { localReadEndpoints, localWriteEndpoints, localQueryVars } =
    collectLocalBindings(sourceFile);

  const ctx: DiagnosticContext = {
    sourceFile,
    typeChecker,
    isLocalReadEndpoint: (name) => localReadEndpoints.has(name),
    isLocalWriteEndpoint: (name) => localWriteEndpoints.has(name),
    isLocalQueryVar: (name) => localQueryVars.has(name),
    report(node, spec) {
      diagnostics.push(createDiagnostic(sourceFile, node, spec));
    },
  };

  const visit = (node: ts.Node): void => {
    for (const rule of rules) {
      rule.visit(node, ctx);
    }
    ts.forEachChild(node, visit);
  };

  ts.forEachChild(sourceFile, visit);
  return diagnostics;
}
