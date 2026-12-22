import * as ts from "typescript";
import { hasObjectProperty } from "../ast-predicates";
import type { DiagnosticRule } from "./types";

export const routesNotFoundRule: DiagnosticRule = {
  id: "POLYPH730",
  visit(node, ctx) {
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    if (
      ts.isIdentifier(callee) &&
      callee.text === "routes" &&
      node.arguments.length >= 1
    ) {
      const table = node.arguments[0];
      if (
        table &&
        ts.isObjectLiteralExpression(table) &&
        !hasObjectProperty(table, "notFound")
      ) {
        ctx.report(table, {
          code: "POLYPH730",
          severity: "error",
          message: 'routes() definition is missing required "notFound" route.',
          why: "Every route table must define a fallback notFound route.",
          fix: {
            description: "Add notFound: route('*', { component: NotFoundPage }).",
            replacement: 'notFound: route("*", { component: NotFoundPage })',
            target: table.getText(ctx.sourceFile),
          },
        });
      }
    }
  },
};

export const routeRules: ReadonlyArray<DiagnosticRule> = [routesNotFoundRule];
