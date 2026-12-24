import * as ts from "typescript";
import {
  isQueryResultExpression,
  isWriteEndpointNode,
} from "../ast/api-query-types";
import { isInsideQueryEndpointRun } from "../ast/polyph-scopes";
import { hasObjectProperty } from "../ast/ts-ast";
import type { DiagnosticRule } from "./types";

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
    if (!ts.isCallExpression(node)) return;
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
            description:
              "Use a query.read endpoint in query(), or call writeEndpoint.run(...) in invoke.run.",
            replacement:
              "invoke: { run: (ctx, env) => writeEndpoint.run(...), onDone: ..., onError: ... }",
            target: firstArg.getText(ctx.sourceFile),
          },
        });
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

export const apiQueryRules: ReadonlyArray<DiagnosticRule> = [
  rawFetchRule,
  queryWriteEndpointRule,
  exhaustiveQueryMatchRule,
];
