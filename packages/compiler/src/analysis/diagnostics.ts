import * as ts from "typescript";
import type { SingleFileAnalysis } from "./program";
import { apiQueryRules } from "./rules/api-query-rules";
import { habitRules } from "./rules/habit-rules";
import { machineRules } from "./rules/machine-rules";
import { routeRules } from "./rules/route-rules";
import {
  createDiagnostic,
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
  localWriteEndpoints: Set<string>;
  localQueryVars: Set<string>;
} {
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
  return { localWriteEndpoints, localQueryVars };
}

export function collectDiagnostics(
  analysis: SingleFileAnalysis,
  rules: ReadonlyArray<DiagnosticRule> = defaultDiagnosticRules,
): PolyphDiagnostic[] {
  const { sourceFile, typeChecker } = analysis;
  const diagnostics: PolyphDiagnostic[] = [];
  const { localWriteEndpoints, localQueryVars } =
    collectLocalBindings(sourceFile);

  const ctx: DiagnosticContext = {
    sourceFile,
    typeChecker,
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
