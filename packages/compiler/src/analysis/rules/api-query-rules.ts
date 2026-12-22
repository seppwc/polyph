import * as ts from "typescript";
import {
  isQueryResultExpression,
  isWriteEndpointNode,
} from "../ast/api-query-types";
import { isInsideDefineApiRun } from "../ast/polyph-scopes";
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

    if (isRawFetch && !isInsideDefineApiRun(node)) {
      ctx.report(node, {
        code: "POLYPH405",
        severity: "error",
        message: 'Raw "fetch" is only allowed inside defineApi run.',
        why: "Network requests must live in defineApi.read or defineApi.write so caching, invalidation, and mocking work deterministically.",
        fix: {
          description:
            "Move fetch into defineApi.read({ run }) or defineApi.write({ run }).",
          replacement:
            "defineApi.read({ args: t.object({}), returns: ..., run: async () => fetch(...) })",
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
          message: "Cannot pass a defineApi.write endpoint to query().",
          why: "query() only accepts defineApi.read endpoints; write endpoints must run inside machine invoke.src.",
          fix: {
            description:
              "Use a defineApi.read endpoint in query(), or call writeEndpoint.run(...) in invoke.src.",
            replacement:
              "invoke: { src: (ctx, env) => writeEndpoint.run(...), onDone: ..., onError: ... }",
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
