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
            'Example "mocks" must be a Map keyed by endpoint reference, not an object literal or string key.',
          why: "Endpoint-keyed Maps prevent raw URL string drift and allow mock validation against endpoint.returns schemas.",
          fix: {
            description: "Use new Map([[endpointRef, mockValue]]) for example mocks.",
            replacement: "new Map([[myEndpoint, ...]])",
            target: mocks.getText(ctx.sourceFile),
          },
        });
        continue;
      }

      if (
        ts.isNewExpression(mocks) &&
        ts.isIdentifier(mocks.expression) &&
        mocks.expression.text === "Map" &&
        mocks.arguments &&
        mocks.arguments.length >= 1
      ) {
        const entriesArg = unwrapParens(mocks.arguments[0]!);
        if (!ts.isArrayLiteralExpression(entriesArg)) continue;
        for (const entry of entriesArg.elements) {
          const pair = unwrapParens(entry);
          if (!ts.isArrayLiteralExpression(pair) || pair.elements.length < 1) {
            continue;
          }
          const keyNode = pair.elements[0]!;
          if (isStringKeyNode(keyNode)) {
            ctx.report(keyNode, {
              code: "POLYPH550",
              severity: "error",
              message:
                'String key used in example "mocks"; keys must be query endpoint references.',
              why: "Endpoint-keyed Maps prevent raw URL string drift and allow mock validation against endpoint.returns schemas.",
              fix: {
                description: "Replace the string key with the query endpoint variable.",
                replacement: "myEndpoint",
                target: keyNode.getText(ctx.sourceFile),
              },
            });
          }
        }
      }
    }
  },
};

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
          if (
            !ts.isNewExpression(mocks) ||
            !ts.isIdentifier(mocks.expression) ||
            mocks.expression.text !== "Map" ||
            !mocks.arguments ||
            mocks.arguments.length < 1
          ) {
            continue;
          }
          const entriesArg = unwrapParens(mocks.arguments[0]!);
          if (!ts.isArrayLiteralExpression(entriesArg)) continue;
          for (const entry of entriesArg.elements) {
            const pair = unwrapParens(entry);
            if (!ts.isArrayLiteralExpression(pair) || pair.elements.length < 2) {
              continue;
            }
            const keyNode = unwrapParens(pair.elements[0]!);
            const valNode = unwrapParens(pair.elements[1]!);
            if (!ts.isIdentifier(keyNode)) continue;
            const status = coverage.get(keyNode.text);
            if (!status) continue;
            if (expressionCanThrowOrReject(valNode)) {
              status.error = true;
            } else {
              status.ready = true;
            }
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
            description: `Add component examples mocking "${ep}" for: ${missing.join(", ")}.`,
            replacement: `examples: [{ name: "${ep} ${missing[0]}", mocks: new Map([[${ep}, ...]]), expect: { ... } }]`,
          },
        });
      }
    }
  },
};
