import * as ts from "typescript";
import { getPropertyChain, hasObjectProperty } from "../../ast/ts-ast";
import {
  collectRouteTableFromCall,
  findRedirectCycles,
} from "../../route-ast";
import type { DiagnosticRule } from "../types";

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
            kind: "hint",
            description: "Add notFound: route('*', { component: NotFoundPage }).",
            replacement: 'notFound: route("*", { component: NotFoundPage })',
            target: table.getText(ctx.sourceFile),
          },
        });
      }
    }
  },
};

export const routeGuardLoopRule: DiagnosticRule = {
  id: "POLYPH720",
  visit(node, ctx) {
    if (!ts.isCallExpression(node)) return;
    const table = collectRouteTableFromCall(node);
    if (!table) return;

    const { tableVarName, routes: routeMap } = table;
    const edges = new Map<string, Set<string>>();
    for (const [routeName, info] of routeMap.entries()) {
      const targets = new Set<string>();
      edges.set(routeName, targets);
      if (!info.guardNode) continue;

      const scanGuard = (n: ts.Node): void => {
        if (ts.isCallExpression(n)) {
          const chain = getPropertyChain(n.expression);
          if (chain && chain.length >= 2) {
            const [rootIdent, ...rest] = chain;
            const targetRoute = rest.join(".");
            if (
              (!tableVarName || rootIdent === tableVarName) &&
              routeMap.has(targetRoute)
            ) {
              targets.add(targetRoute);
            }
          } else if (
            ts.isIdentifier(n.expression) &&
            n.expression.text === "redirect" &&
            n.arguments.length >= 1
          ) {
            const firstArg = n.arguments[0]!;
            if (
              ts.isStringLiteral(firstArg) ||
              ts.isNoSubstitutionTemplateLiteral(firstArg)
            ) {
              const targetRoute = firstArg.text;
              if (routeMap.has(targetRoute)) {
                targets.add(targetRoute);
              }
            }
          }
        }
        ts.forEachChild(n, scanGuard);
      };

      scanGuard(info.guardNode);
    }

    for (const cycle of findRedirectCycles(edges)) {
      const reportKey = cycle[0]!;
      const reportNode = routeMap.get(reportKey)?.guardNode ?? node;
      ctx.report(reportNode, {
        code: "POLYPH720",
        severity: "error",
        message: `Route guard redirect loop detected: ${cycle.join(" -> ")}.`,
        why: "Route guards must not form redirect cycles, which cause infinite navigation loops.",
        fix: {
          kind: "hint",
          description:
            "Break the guard redirect cycle so at least one target route allows navigation.",
          replacement: "true",
          target: reportNode.getText(ctx.sourceFile),
        },
      });
    }
  },
};

export const routeTableRules: ReadonlyArray<DiagnosticRule> = [
  routesNotFoundRule,
  routeGuardLoopRule,
];
