import * as ts from "typescript";
import { getPropertyValue } from "../ast/ts-ast";
import type { DiagnosticRule } from "./types";

function isComponentCall(
  node: ts.Node,
): node is ts.CallExpression & {
  arguments: ts.NodeArray<ts.Expression>;
} {
  return (
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "component" &&
    node.arguments.length >= 2
  );
}

function unwrapParens(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current)) {
    current = current.expression;
  }
  return current;
}

function isStringKeyNode(node: ts.Expression): boolean {
  const unwrapped = unwrapParens(node);
  return (
    ts.isStringLiteral(unwrapped) ||
    ts.isNoSubstitutionTemplateLiteral(unwrapped) ||
    ts.isTemplateExpression(unwrapped)
  );
}

export const exampleMocksRule: DiagnosticRule = {
  id: "POLYPH550",
  visit(node, ctx) {
    if (!isComponentCall(node)) return;
    const defArg = unwrapParens(node.arguments[1]!);
    if (!ts.isObjectLiteralExpression(defArg)) return;

    const examplesExpr = getPropertyValue(defArg, "examples");
    if (!examplesExpr) return;
    const examplesArr = unwrapParens(examplesExpr);
    if (!ts.isArrayLiteralExpression(examplesArr)) return;

    for (const el of examplesArr.elements) {
      const exampleObj = unwrapParens(el);
      if (!ts.isObjectLiteralExpression(exampleObj)) continue;
      const mocksExpr = getPropertyValue(exampleObj, "mocks");
      if (!mocksExpr) continue;
      const mocks = unwrapParens(mocksExpr);

      if (ts.isObjectLiteralExpression(mocks)) {
        ctx.report(mocks, {
          code: "POLYPH550",
          severity: "error",
          message:
            'Example "mocks" must be a list of mock(endpoint, value), not an object literal.',
          why: "Mocks tied to an endpoint prevent raw URL string drift and are validated against its returns schema.",
          fix: {
            kind: "hint",
            description: "List a mock(endpoint, value) for each endpoint.",
            replacement: "[mock(myEndpoint, ...)]",
            target: mocks.getText(ctx.sourceFile),
          },
        });
        continue;
      }

      for (const { endpoint } of readMockEntries(mocks)) {
        if (!isStringKeyNode(endpoint)) continue;
        ctx.report(endpoint, {
          code: "POLYPH550",
          severity: "error",
          message:
            'String key used in example "mocks"; keys must be query endpoint references.',
          why: "Mocks tied to an endpoint prevent raw URL string drift and are validated against its returns schema.",
          fix: {
            kind: "hint",
            description: "Replace the string key with the query endpoint variable.",
            replacement: "myEndpoint",
            target: endpoint.getText(ctx.sourceFile),
          },
        });
      }
    }
  },
};

type MockOutcome = "ready" | "error" | "pending";

interface MockEntryNode {
  readonly endpoint: ts.Expression;
  readonly outcome: MockOutcome;
}

/** Reads `[mock(endpoint, value)]` and `new Map([[endpoint, value]])`. */
function readMockEntries(mocks: ts.Expression): MockEntryNode[] {
  const entries =
    ts.isNewExpression(mocks) && mocks.arguments?.[0]
      ? unwrapParens(mocks.arguments[0])
      : mocks;
  if (!ts.isArrayLiteralExpression(entries)) return [];
  return entries.elements.flatMap((element) => {
    const entry = unwrapParens(element);
    if (ts.isArrayLiteralExpression(entry)) {
      return toMockEntry(entry.elements[0], entry.elements[1]);
    }
    if (!ts.isCallExpression(entry)) return [];
    const [endpoint, value] = entry.arguments;
    if (ts.isPropertyAccessExpression(entry.expression)) {
      const helper = entry.expression.name.text;
      return helper === "error" || helper === "pending"
        ? toMockEntry(endpoint, undefined, helper)
        : [];
    }
    return toMockEntry(endpoint, value);
  });
}

function toMockEntry(
  endpoint: ts.Expression | undefined,
  value: ts.Expression | undefined,
  outcome: MockOutcome = value && expressionCanThrowOrReject(value)
    ? "error"
    : "ready",
): MockEntryNode[] {
  return endpoint ? [{ endpoint: unwrapParens(endpoint), outcome }] : [];
}

function collectQueriedEndpoints(viewNode: ts.Node): string[] {
  const endpoints = new Set<string>();
  const visit = (n: ts.Node): void => {
    if (
      ts.isCallExpression(n) &&
      ts.isIdentifier(n.expression) &&
      n.expression.text === "query" &&
      n.arguments.length >= 1
    ) {
      const ep = unwrapParens(n.arguments[0]!);
      if (ts.isIdentifier(ep)) {
        endpoints.add(ep.text);
      }
    }
    ts.forEachChild(n, visit);
  };
  ts.forEachChild(viewNode, visit);
  return Array.from(endpoints);
}

function isReadEndpointNode(
  expr: ts.Expression,
  typeChecker: ts.TypeChecker,
): boolean {
  const type = typeChecker.getTypeAtLocation(expr);
  const kindSym = type.getProperty("kind");
  if (!kindSym) return false;
  const kindType = typeChecker.getTypeOfSymbolAtLocation(kindSym, expr);
  return kindType.isStringLiteral() && kindType.value === "read";
}

function collectRegisteredReadEndpoints(
  defObj: ts.ObjectLiteralExpression,
  typeChecker: ts.TypeChecker,
): string[] {
  const endpoints = new Set<string>();
  const queriesExpr = getPropertyValue(defObj, "queries");
  if (!queriesExpr) return [];
  const queriesObj = unwrapParens(queriesExpr);
  if (!ts.isObjectLiteralExpression(queriesObj)) return [];

  for (const prop of queriesObj.properties) {
    let valExpr: ts.Expression | undefined;
    if (ts.isPropertyAssignment(prop)) {
      valExpr = unwrapParens(prop.initializer);
    } else if (ts.isShorthandPropertyAssignment(prop)) {
      valExpr = prop.name;
    }
    if (!valExpr) continue;
    if (
      ts.isCallExpression(valExpr) &&
      ts.isPropertyAccessExpression(valExpr.expression) &&
      valExpr.expression.name.text === "from"
    ) {
      valExpr = unwrapParens(valExpr.expression.expression);
    }
    if (ts.isIdentifier(valExpr) && isReadEndpointNode(valExpr, typeChecker)) {
      endpoints.add(valExpr.text);
    }
  }
  return Array.from(endpoints);
}

function expressionCanThrowOrReject(expr: ts.Expression): boolean {
  let found = false;
  const visit = (n: ts.Node): void => {
    if (found) return;
    if (ts.isThrowStatement(n)) {
      found = true;
      return;
    }
    if (
      ts.isCallExpression(n) &&
      ts.isPropertyAccessExpression(n.expression) &&
      ts.isIdentifier(n.expression.expression) &&
      n.expression.expression.text === "Promise" &&
      n.expression.name.text === "reject"
    ) {
      found = true;
      return;
    }
    if (
      ts.isNewExpression(n) &&
      ts.isIdentifier(n.expression) &&
      n.expression.text === "Error"
    ) {
      found = true;
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(expr);
  return found;
}

export const queryStatusCoverageRule: DiagnosticRule = {
  id: "POLYPH540",
  visit(node, ctx) {
    if (!isComponentCall(node)) return;
    const defArg = unwrapParens(node.arguments[1]!);
    if (!ts.isObjectLiteralExpression(defArg)) return;

    const viewProp = defArg.properties.find(
      (p) =>
        (ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p)) &&
        ts.isIdentifier(p.name) &&
        p.name.text === "view",
    );
    if (!viewProp) return;

    const queriedEndpoints = Array.from(
      new Set([
        ...collectQueriedEndpoints(viewProp),
        ...collectRegisteredReadEndpoints(defArg, ctx.typeChecker),
      ]),
    );
    if (queriedEndpoints.length === 0) return;

    const coverage = new Map<string, { ready: boolean; error: boolean }>();
    for (const ep of queriedEndpoints) {
      coverage.set(ep, { ready: false, error: false });
    }

    const examplesExpr = getPropertyValue(defArg, "examples");
    if (examplesExpr) {
      const examplesArr = unwrapParens(examplesExpr);
      if (ts.isArrayLiteralExpression(examplesArr)) {
        for (const el of examplesArr.elements) {
          const exampleObj = unwrapParens(el);
          if (!ts.isObjectLiteralExpression(exampleObj)) continue;
          const mocksExpr = getPropertyValue(exampleObj, "mocks");
          if (!mocksExpr) continue;
          const mocks = unwrapParens(mocksExpr);
          for (const { endpoint, outcome } of readMockEntries(mocks)) {
            if (!ts.isIdentifier(endpoint) || outcome === "pending") continue;
            const status = coverage.get(endpoint.text);
            if (status) status[outcome] = true;
          }
        }
      }
    }

    for (const [ep, status] of coverage.entries()) {
      const missing: string[] = [];
      if (!status.ready) missing.push("ready");
      if (!status.error) missing.push("error");
      if (missing.length > 0) {
        ctx.report(examplesExpr ?? viewProp, {
          code: "POLYPH540",
          severity: "warning",
          message: `Query "${ep}" is missing example coverage for status: ${missing.join(", ")}.`,
          why: "Component examples must cover both ready and error query states so all .match() branches are verified.",
          fix: {
            kind: "hint",
            description: `Add component examples mocking "${ep}" for: ${missing.join(", ")}.`,
            replacement: missing
              .map((status) =>
                status === "error"
                  ? `mocks: [mock.error(${ep}, "...")]`
                  : `mocks: [mock(${ep}, ...)]`,
              )
              .join(" and "),
          },
        });
      }
    }
  },
};
