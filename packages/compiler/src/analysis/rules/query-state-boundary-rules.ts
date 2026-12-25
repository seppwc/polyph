import * as ts from "typescript";
import { isQueryResultExpression } from "../ast/api-query-types";
import {
  getEnclosingMachineBuilderName,
  getNearestEnclosingMachineBuilder,
} from "../ast/polyph-scopes";
import { getPropertyNameText } from "../ast/ts-ast";
import type { DiagnosticContext, DiagnosticRule } from "./types";

function isQueryResultOrData(
  expr: ts.Expression,
  ctx: DiagnosticContext,
): boolean {
  if (
    isQueryResultExpression(expr, ctx.typeChecker, ctx.isLocalQueryVar)
  ) {
    return true;
  }
  if (
    ts.isPropertyAccessExpression(expr) &&
    (expr.name.text === "data" || expr.name.text === "error") &&
    isQueryResultExpression(
      expr.expression,
      ctx.typeChecker,
      ctx.isLocalQueryVar,
    )
  ) {
    return true;
  }
  return false;
}

function checkObjectLiteralForQueryValues(
  obj: ts.ObjectLiteralExpression,
  ctx: DiagnosticContext,
  spec: {
    readonly code: "POLYPH408" | "POLYPH710";
    readonly message: string;
    readonly why: string;
  },
): void {
  for (const prop of obj.properties) {
    let valExpr: ts.Expression | undefined;
    if (ts.isPropertyAssignment(prop)) {
      valExpr = prop.initializer;
    } else if (ts.isShorthandPropertyAssignment(prop)) {
      valExpr = prop.name;
    }
    if (valExpr && isQueryResultOrData(valExpr, ctx)) {
      ctx.report(prop, {
        code: spec.code,
        severity: "error",
        message: spec.message,
        why: spec.why,
        fix: {
          kind: "hint",
          description:
            'Declare the query in "queries" and read it in view with queries.items.match(...).',
          replacement: "queries: { items: endpoint }",
          target: prop.getText(ctx.sourceFile),
        },
      });
    }
  }
}

function checkFunctionReturnObjectForQueryValues(
  fn: ts.FunctionLikeDeclaration,
  ctx: DiagnosticContext,
  spec: {
    readonly code: "POLYPH408" | "POLYPH710";
    readonly message: string;
    readonly why: string;
  },
): void {
  if (!fn.body) return;

  if (!ts.isBlock(fn.body)) {
    const expr = ts.isParenthesizedExpression(fn.body)
      ? fn.body.expression
      : fn.body;
    if (ts.isObjectLiteralExpression(expr)) {
      checkObjectLiteralForQueryValues(expr, ctx, spec);
    }
    return;
  }

  const visitReturn = (n: ts.Node): void => {
    if (ts.isFunctionLike(n) && n !== fn) return;
    if (ts.isReturnStatement(n) && n.expression) {
      const expr = ts.isParenthesizedExpression(n.expression)
        ? n.expression.expression
        : n.expression;
      if (ts.isObjectLiteralExpression(expr)) {
        checkObjectLiteralForQueryValues(expr, ctx, spec);
      }
    }
    ts.forEachChild(n, visitReturn);
  };
  ts.forEachChild(fn.body, visitReturn);
}

const POLYPH408_SPEC = {
  code: "POLYPH408" as const,
  message: "Query result cannot be assigned into machine ctx.",
  why: "Server state lives in the query cache as the single source of truth, never duplicated in machine ctx.",
};

const POLYPH710_SPEC = {
  code: "POLYPH710" as const,
  message: "Store cannot mirror query results.",
  why: "Server state lives in the query cache as the single source of truth; stores hold client state only.",
};

export const queryInMachineCtxRule: DiagnosticRule = {
  id: "POLYPH408",
  visit(node, ctx) {
    if (
      ts.isPropertyAssignment(node) &&
      getPropertyNameText(node.name) === "ctx" &&
      ts.isObjectLiteralExpression(node.initializer) &&
      ts.isObjectLiteralExpression(node.parent)
    ) {
      const builder = getEnclosingMachineBuilderName(node.parent);
      if (builder === "component" || builder === "machine") {
        checkObjectLiteralForQueryValues(node.initializer, ctx, POLYPH408_SPEC);
      }
      return;
    }

    if (
      (ts.isPropertyAssignment(node) || ts.isMethodDeclaration(node)) &&
      getPropertyNameText(node.name) === "assign"
    ) {
      const builder = getNearestEnclosingMachineBuilder(node);
      if (builder !== "component" && builder !== "machine") return;
      const fn = ts.isPropertyAssignment(node) ? node.initializer : node;
      if (!ts.isFunctionLike(fn)) return;
      checkFunctionReturnObjectForQueryValues(fn, ctx, POLYPH408_SPEC);
    }
  },
};

export const queryInStoreRule: DiagnosticRule = {
  id: "POLYPH710",
  visit(node, ctx) {
    if (
      ts.isPropertyAssignment(node) &&
      getPropertyNameText(node.name) === "ctx" &&
      ts.isObjectLiteralExpression(node.parent)
    ) {
      const builder = getEnclosingMachineBuilderName(node.parent);
      if (builder === "store") {
        if (ts.isObjectLiteralExpression(node.initializer)) {
          checkObjectLiteralForQueryValues(node.initializer, ctx, POLYPH710_SPEC);
        } else if (ts.isFunctionLike(node.initializer)) {
          checkFunctionReturnObjectForQueryValues(
            node.initializer,
            ctx,
            POLYPH710_SPEC,
          );
        }
      }
      return;
    }

    if (
      (ts.isPropertyAssignment(node) || ts.isMethodDeclaration(node)) &&
      getPropertyNameText(node.name) === "assign"
    ) {
      const builder = getNearestEnclosingMachineBuilder(node);
      if (builder !== "store") return;
      const fn = ts.isPropertyAssignment(node) ? node.initializer : node;
      if (!ts.isFunctionLike(fn)) return;
      checkFunctionReturnObjectForQueryValues(fn, ctx, POLYPH710_SPEC);
    }
  },
};

export const queryStateBoundaryRules: ReadonlyArray<DiagnosticRule> = [
  queryInMachineCtxRule,
  queryInStoreRule,
];
