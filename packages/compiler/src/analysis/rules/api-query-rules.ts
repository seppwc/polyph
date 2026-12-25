import * as ts from "typescript";
import {
  endpointRequiresArgs,
  isApiEndpointNode,
  isBoundWriteEndpointNode,
  isQueryResultExpression,
  isWriteEndpointNode,
  typeIncludesNull,
} from "../ast/api-query-types";
import {
  isInsideQueryEndpointRun,
  isInsideViewCallback,
} from "../ast/polyph-scopes";
import { getPropertyValue, hasObjectProperty } from "../ast/ts-ast";
import type { DiagnosticRule } from "./types";

function unwrapParens(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current)) {
    current = current.expression;
  }
  return current;
}

function isComponentDefCall(
  node: ts.Node,
): node is ts.CallExpression & { arguments: ts.NodeArray<ts.Expression> } {
  return (
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "component" &&
    node.arguments.length >= 2
  );
}

export const rawFetchRule: DiagnosticRule = {
  id: "POLYPH405",
  visit(node, ctx) {
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    const isRawFetch =
      (ts.isIdentifier(callee) && callee.text === "fetch") ||
      (ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        (callee.expression.text === "globalThis" ||
          callee.expression.text === "window") &&
        callee.name.text === "fetch");

    if (isRawFetch && !isInsideQueryEndpointRun(node)) {
      ctx.report(node, {
        code: "POLYPH405",
        severity: "error",
        message: 'Raw "fetch" is only allowed inside query.read or query.write run.',
        why: "Network requests must live in query.read or query.write so caching, invalidation, and mocking work deterministically.",
        fix: {
          kind: "hint",
          description:
            "Move fetch into query.read({ run }) or query.write({ run }).",
          replacement:
            "query.read({ args: t.object({}), returns: ..., run: async () => fetch(...) })",
          target: node.getText(ctx.sourceFile),
        },
      });
    }
  },
};

export const queryWriteEndpointRule: DiagnosticRule = {
  id: "POLYPH511",
  visit(node, ctx) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (
        ts.isIdentifier(callee) &&
        callee.text === "query" &&
        node.arguments.length >= 1
      ) {
        const firstArg = node.arguments[0];
        if (
          firstArg &&
          isWriteEndpointNode(
            firstArg,
            ctx.typeChecker,
            ctx.isLocalWriteEndpoint,
          )
        ) {
          ctx.report(firstArg, {
            code: "POLYPH511",
            severity: "error",
            message: "Cannot pass a query.write endpoint to query().",
            why: "query() only accepts query.read endpoints; write endpoints must run inside machine invoke.run.",
            fix: {
              kind: "hint",
              description:
                "Use a query.read endpoint in query(), or bind the write endpoint in invoke.run.",
              replacement:
                "invoke: { run: writeEndpoint.from(({ props, ctx, event }) => ...), onDone: ..., onError: ... }",
              target: firstArg.getText(ctx.sourceFile),
            },
          });
        }
      }
    }

    if (isComponentDefCall(node)) {
      const defArg = unwrapParens(node.arguments[1]!);
      if (!ts.isObjectLiteralExpression(defArg)) return;
      const queriesExpr = getPropertyValue(defArg, "queries");
      if (!queriesExpr) return;
      const queriesObj = unwrapParens(queriesExpr);
      if (!ts.isObjectLiteralExpression(queriesObj)) return;

      for (const prop of queriesObj.properties) {
        let valExpr: ts.Expression | undefined;
        if (ts.isPropertyAssignment(prop)) {
          valExpr = unwrapParens(prop.initializer);
        } else if (ts.isShorthandPropertyAssignment(prop)) {
          valExpr = prop.name;
        }
        if (!valExpr) continue;
        if (
          isWriteEndpointNode(
            valExpr,
            ctx.typeChecker,
            ctx.isLocalWriteEndpoint,
          ) ||
          isBoundWriteEndpointNode(
            valExpr,
            ctx.typeChecker,
            ctx.isLocalWriteEndpoint,
          )
        ) {
          ctx.report(valExpr, {
            code: "POLYPH511",
            severity: "error",
            message: "Component queries only accept query.read endpoints.",
            why: "queries is for declarative reads only; write endpoints must run inside machine invoke.run.",
            fix: {
              kind: "hint",
              description:
                "Use a query.read endpoint in queries, or move the write endpoint to invoke.run.",
              replacement:
                "invoke: { run: writeEndpoint.from(({ props, ctx, event }) => ...), onDone: ..., onError: ... }",
              target: valExpr.getText(ctx.sourceFile),
            },
          });
        }
      }
    }
  },
};

export const endpointBindingRule: DiagnosticRule = {
  id: "POLYPH512",
  visit(node, ctx) {
    if (!isComponentDefCall(node)) return;
    const defArg = unwrapParens(node.arguments[1]!);
    if (!ts.isObjectLiteralExpression(defArg)) return;

    const checkBindingExpr = (
      valExpr: ts.Expression,
      location: "queries" | "invoke.run",
    ): void => {
      if (
        ts.isCallExpression(valExpr) &&
        ts.isPropertyAccessExpression(valExpr.expression) &&
        valExpr.expression.name.text === "from"
      ) {
        if (location === "invoke.run" && valExpr.arguments.length >= 1) {
          const selector = valExpr.arguments[0]!;
          const selectorType = ctx.typeChecker.getTypeAtLocation(selector);
          const sigs = selectorType.getCallSignatures();
          if (sigs.some((sig) => typeIncludesNull(sig.getReturnType()))) {
            ctx.report(selector, {
              code: "POLYPH512",
              severity: "error",
              message: "null is not allowed in invoke.run.",
              why: "Returning null skips a read in queries (status idle), but invoke.run always executes an endpoint.",
              fix: {
                kind: "hint",
                description: "Return endpoint args without null in invoke.run.",
                replacement: "endpoint.from(({ props, ctx, event }) => ({ ... }))",
                target: selector.getText(ctx.sourceFile),
              },
            });
          }
        }
        return;
      }

      if (
        isApiEndpointNode(
          valExpr,
          ctx.typeChecker,
          ctx.isLocalReadEndpoint,
          ctx.isLocalWriteEndpoint,
        ) &&
        endpointRequiresArgs(valExpr, ctx.typeChecker)
      ) {
        ctx.report(valExpr, {
          code: "POLYPH512",
          severity: "error",
          message: `Endpoint "${valExpr.getText(ctx.sourceFile)}" has args and must be bound with .from() in ${location}.`,
          why: "Only endpoints with no args can be listed bare; endpoints with args must use .from() to bind args from props, ctx, or event.",
          fix: {
            kind: "hint",
            description: "Bind endpoint arguments using .from().",
            replacement: `${valExpr.getText(ctx.sourceFile)}.from(({ props, ctx }) => ({ ... }))`,
            target: valExpr.getText(ctx.sourceFile),
          },
        });
      }
    };

    const queriesExpr = getPropertyValue(defArg, "queries");
    if (queriesExpr) {
      const queriesObj = unwrapParens(queriesExpr);
      if (ts.isObjectLiteralExpression(queriesObj)) {
        for (const prop of queriesObj.properties) {
          let valExpr: ts.Expression | undefined;
          if (ts.isPropertyAssignment(prop)) {
            valExpr = unwrapParens(prop.initializer);
          } else if (ts.isShorthandPropertyAssignment(prop)) {
            valExpr = prop.name;
          }
          if (valExpr) {
            checkBindingExpr(valExpr, "queries");
          }
        }
      }
    }

    const statesExpr = getPropertyValue(defArg, "states");
    if (statesExpr) {
      const statesObj = unwrapParens(statesExpr);
      if (ts.isObjectLiteralExpression(statesObj)) {
        for (const stateProp of statesObj.properties) {
          if (!ts.isPropertyAssignment(stateProp)) continue;
          const stateObj = unwrapParens(stateProp.initializer);
          if (!ts.isObjectLiteralExpression(stateObj)) continue;
          const invokeExpr = getPropertyValue(stateObj, "invoke");
          if (!invokeExpr) continue;
          const invokeObj = unwrapParens(invokeExpr);
          if (!ts.isObjectLiteralExpression(invokeObj)) continue;
          const runExpr = getPropertyValue(invokeObj, "run");
          if (runExpr) {
            checkBindingExpr(unwrapParens(runExpr), "invoke.run");
          }
        }
      }
    }
  },
};

export const exhaustiveQueryMatchRule: DiagnosticRule = {
  id: "POLYPH510",
  visit(node, ctx) {
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    if (
      ts.isPropertyAccessExpression(callee) &&
      callee.name.text === "match" &&
      node.arguments.length >= 1 &&
      isQueryResultExpression(
        callee.expression,
        ctx.typeChecker,
        ctx.isLocalQueryVar,
      )
    ) {
      const handlers = node.arguments[0];
      if (handlers && ts.isObjectLiteralExpression(handlers)) {
        const required = ["loading", "error", "ready"] as const;
        const missing = required.filter(
          (key) => !hasObjectProperty(handlers, key),
        );
        if (missing.length > 0) {
          ctx.report(handlers, {
            code: "POLYPH510",
            severity: "error",
            message: `Incomplete query .match(): missing ${missing.join(", ")}.`,
            why: "All query consumers must exhaustively handle loading, error, and ready states.",
            fix: {
              kind: "hint",
              description: `Add missing handler(s): ${missing.join(", ")}.`,
              replacement:
                "{ loading: () => ..., error: (err, retry) => ..., ready: (data) => ... }",
              target: handlers.getText(ctx.sourceFile),
            },
          });
        }
      }
    }
  },
};

export const queryInViewRule: DiagnosticRule = {
  id: "POLYPH520",
  visit(node, ctx) {
    if (
      !ts.isCallExpression(node) ||
      !ts.isIdentifier(node.expression) ||
      node.expression.text !== "query" ||
      !isInsideViewCallback(node)
    ) {
      return;
    }
    const [endpoint, args] = node.arguments;
    if (!endpoint) return;
    const endpointText = endpoint.getText(ctx.sourceFile);
    ctx.report(node, {
      code: "POLYPH520",
      severity: "warning",
      message: "query(endpoint, args) in view is deprecated; declare the query in queries.",
      why: "Queries declared next to props and states can be read by polyph check, polyph test and polyph digest, and view stays free of requests.",
      fix: {
        kind: "hint",
        description: `Move the call to "queries" and read "queries.<name>" in view.`,
        replacement: `queries: { result: ${endpointText}${args ? `.from(({ props, ctx }) => (${args.getText(ctx.sourceFile)}))` : ""} }`,
        target: node.getText(ctx.sourceFile),
      },
    });
  },
};

export const apiQueryRules: ReadonlyArray<DiagnosticRule> = [
  rawFetchRule,
  queryWriteEndpointRule,
  endpointBindingRule,
  exhaustiveQueryMatchRule,
  queryInViewRule,
];
