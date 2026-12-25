import * as ts from "typescript";
import type { SingleFileAnalysis } from "./program";
import {
  collectRouteTableFromCall,
  type CollectedRouteTable,
} from "./route-ast";
import { accessibilityRule } from "./rules/accessibility-rule";
import { apiQueryRules } from "./rules/api-query-rules";
import {
  exampleMocksRule,
  queryStatusCoverageRule,
} from "./rules/example-rules";
import { reactHabitsRule } from "./rules/habits/react-habit-rules";
import { xstateHabitsRule } from "./rules/habits/xstate-habit-rules";
import { machineGraphRules } from "./rules/machine-graph-rules";
import { machineRules } from "./rules/machine-rules";
import { queryStateBoundaryRules } from "./rules/query-state-boundary-rules";
import { routeTableRules } from "./rules/routes/route-table-rules";
import { typedNavigationRules } from "./rules/routes/typed-navigation-rule";
import {
  createDiagnostic,
  createSpanFromOffsets,
  type DiagnosticContext,
  type DiagnosticRule,
} from "./rules/types";
import { viewReactivityRule } from "./rules/view-reactivity-rule";
import { viewRules } from "./rules/view-rules";
import { getDiagnosticDocRef } from "../core/diagnostic-catalog";
import type { PolyphDiagnostic } from "../core/types";

export const defaultDiagnosticRules: ReadonlyArray<DiagnosticRule> = [
  reactHabitsRule,
  xstateHabitsRule,
  ...machineRules,
  ...machineGraphRules,
  ...queryStateBoundaryRules,
  ...apiQueryRules,
  exampleMocksRule,
  ...viewRules,
  viewReactivityRule,
  accessibilityRule,
  ...routeTableRules,
  ...typedNavigationRules,
];

export const strictDiagnosticRules: ReadonlyArray<DiagnosticRule> = [
  ...defaultDiagnosticRules,
  queryStatusCoverageRule,
];

interface AnalysisIndex {
  readonly localReadEndpoints: ReadonlySet<string>;
  readonly localWriteEndpoints: ReadonlySet<string>;
  readonly localQueryVars: ReadonlySet<string>;
  readonly routeTables: ReadonlyArray<CollectedRouteTable>;
}

function buildAnalysisIndex(sourceFile: ts.SourceFile): AnalysisIndex {
  const localReadEndpoints = new Set<string>();
  const localWriteEndpoints = new Set<string>();
  const localQueryVars = new Set<string>();
  const routeTables: CollectedRouteTable[] = [];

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
        callee.expression.text === "query" &&
        callee.name.text === "read"
      ) {
        localReadEndpoints.add(node.name.text);
      } else if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === "query" &&
        callee.name.text === "write"
      ) {
        localWriteEndpoints.add(node.name.text);
      } else if (ts.isIdentifier(callee) && callee.text === "query") {
        localQueryVars.add(node.name.text);
      }
    }

    if (ts.isCallExpression(node)) {
      const table = collectRouteTableFromCall(node);
      if (table) {
        routeTables.push(table);
      }
    }

    ts.forEachChild(node, visit);
  };

  ts.forEachChild(sourceFile, visit);
  return {
    localReadEndpoints,
    localWriteEndpoints,
    localQueryVars,
    routeTables,
  };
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
      docRef: getDiagnosticDocRef("POLYPH100"),
    });
  }

  const index = buildAnalysisIndex(sourceFile);

  const ctx: DiagnosticContext = {
    sourceFile,
    typeChecker,
    routeTables: index.routeTables,
    isLocalReadEndpoint: (name) => index.localReadEndpoints.has(name),
    isLocalWriteEndpoint: (name) => index.localWriteEndpoints.has(name),
    isLocalQueryVar: (name) => index.localQueryVars.has(name),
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
