import * as ts from "typescript";
import {
  getPropertyChain,
  getPropertyNameText,
  isStringLikeExpression,
} from "../../ast/ts-ast";
import type { CollectedRouteTable } from "../../route-ast";
import type { DiagnosticContext, DiagnosticRule } from "../types";

function checkRouteHelperCall(
  node: ts.CallExpression,
  tables: ReadonlyArray<CollectedRouteTable>,
  ctx: DiagnosticContext,
): void {
  const chain = getPropertyChain(node.expression);
  if (!chain || chain.length < 2) return;
  const [rootIdent, ...rest] = chain;
  const routeName = rest.join(".");

  for (const table of tables) {
    if (table.tableVarName && table.tableVarName !== rootIdent) continue;
    const info = table.routes.get(routeName);
    if (!info) continue;

    const arg = node.arguments[0];
    if (!arg) {
      if (info.requiredParams.size > 0) {
        const missing = Array.from(info.requiredParams).join(", ");
        ctx.report(node, {
          code: "POLYPH310",
          severity: "error",
          message: `Route "${routeName}" is missing required params: ${missing}.`,
          why: "Typed route helpers require all declared path params to prevent broken URLs.",
          fix: {
            description: `Pass required params { ${Array.from(info.requiredParams).map((p) => `${p}: ...`).join(", ")} }.`,
            replacement: `${rootIdent}.${routeName}({ ${Array.from(info.requiredParams).map((p) => `${p}: ""`).join(", ")} })`,
            target: node.getText(ctx.sourceFile),
          },
        });
      }
      return;
    }

    if (ts.isObjectLiteralExpression(arg)) {
      const provided = new Set<string>();
      let hasSpread = false;
      for (const prop of arg.properties) {
        if (ts.isSpreadAssignment(prop)) {
          hasSpread = true;
          continue;
        }
        const key =
          ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)
            ? getPropertyNameText(prop.name)
            : undefined;
        if (!key) continue;
        provided.add(key);

        if (key !== "search" && !info.allParams.has(key)) {
          ctx.report(prop, {
            code: "POLYPH310",
            severity: "error",
            message: `Unknown route param "${key}" for route "${routeName}".`,
            why: "Route helper arguments must match the route's declared params schema.",
            fix: {
              description: `Remove unknown param "${key}" or declare it on the route.`,
              replacement: "",
              target: prop.getText(ctx.sourceFile),
            },
          });
        }
      }

      if (!hasSpread) {
        const missing = Array.from(info.requiredParams).filter(
          (p) => !provided.has(p),
        );
        if (missing.length > 0) {
          ctx.report(arg, {
            code: "POLYPH310",
            severity: "error",
            message: `Route "${routeName}" is missing required params: ${missing.join(", ")}.`,
            why: "Typed route helpers require all declared path params to prevent broken URLs.",
            fix: {
              description: `Provide missing params: ${missing.join(", ")}.`,
              replacement: `{ ${missing.map((p) => `${p}: ...`).join(", ")} }`,
              target: arg.getText(ctx.sourceFile),
            },
          });
        }
      }
    }
    return;
  }
}

export const typedRouteLinksAndNavRule: DiagnosticRule = {
  id: "POLYPH310",
  visit(node, ctx) {
    // 1. Check <Link to={...} />
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      ts.isIdentifier(node.tagName) &&
      node.tagName.text === "Link"
    ) {
      let toAttr: ts.JsxAttribute | undefined;
      let hasSpread = false;
      for (const attr of node.attributes.properties) {
        if (ts.isJsxSpreadAttribute(attr)) {
          hasSpread = true;
        } else if (ts.isJsxAttribute(attr) && attr.name.text === "to") {
          toAttr = attr;
        }
      }

      if (!toAttr && !hasSpread) {
        ctx.report(node, {
          code: "POLYPH310",
          severity: "error",
          message: '<Link> is missing required "to" prop with a typed RouteRef.',
          why: "Navigation must use typed route helpers from routes() rather than raw URL strings.",
          fix: {
            description: "Pass a typed route helper to <Link to={...} />.",
            replacement: "<Link to={appRoutes.home()}>",
            target: node.getText(ctx.sourceFile),
          },
        });
        return;
      }

      if (toAttr?.initializer) {
        if (ts.isStringLiteral(toAttr.initializer)) {
          ctx.report(toAttr.initializer, {
            code: "POLYPH310",
            severity: "error",
            message:
              'Raw URL string in <Link to="..."> is forbidden; use a typed route helper.',
            why: "Polyph forbids stringly-typed URLs so broken links and missing params fail at compile time.",
            fix: {
              description: "Replace the raw URL string with a routes() helper call.",
              replacement: "{appRoutes.home()}",
              target: toAttr.initializer.getText(ctx.sourceFile),
            },
          });
          return;
        }
        if (
          ts.isJsxExpression(toAttr.initializer) &&
          toAttr.initializer.expression &&
          isStringLikeExpression(toAttr.initializer.expression, ctx.typeChecker)
        ) {
          ctx.report(toAttr.initializer.expression, {
            code: "POLYPH310",
            severity: "error",
            message:
              "Raw URL string in <Link to={...}> is forbidden; use a typed route helper.",
            why: "Polyph forbids stringly-typed URLs so broken links and missing params fail at compile time.",
            fix: {
              description:
                "Replace the string expression with a routes() helper call.",
              replacement: "appRoutes.home()",
              target: toAttr.initializer.expression.getText(ctx.sourceFile),
            },
          });
          return;
        }
      }
      return;
    }

    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;

    // 2. Check nav.go(...) / env.nav.go(...)
    if (
      ts.isPropertyAccessExpression(callee) &&
      callee.name.text === "go" &&
      ((ts.isIdentifier(callee.expression) && callee.expression.text === "nav") ||
        (ts.isPropertyAccessExpression(callee.expression) &&
          callee.expression.name.text === "nav"))
    ) {
      const arg = node.arguments[0];
      if (!arg) {
        ctx.report(node, {
          code: "POLYPH310",
          severity: "error",
          message: '"nav.go()" requires a typed RouteRef argument.',
          why: "Imperative navigation must pass a typed route helper from routes().",
          fix: {
            description: "Pass a typed route helper to nav.go().",
            replacement: "nav.go(appRoutes.home())",
            target: node.getText(ctx.sourceFile),
          },
        });
        return;
      }
      if (isStringLikeExpression(arg, ctx.typeChecker)) {
        ctx.report(arg, {
          code: "POLYPH310",
          severity: "error",
          message:
            'Raw URL string in "nav.go()" is forbidden; use a typed route helper.',
          why: "Polyph forbids stringly-typed URLs so broken routes and missing params fail at compile time.",
          fix: {
            description: "Replace the raw URL string with a routes() helper call.",
            replacement: "appRoutes.home()",
            target: arg.getText(ctx.sourceFile),
          },
        });
        return;
      }
      return;
    }

    // 3. Check route helper calls against local routes(...) tables
    if (ctx.routeTables.length > 0) {
      checkRouteHelperCall(node, ctx.routeTables, ctx);
    }
  },
};

export const typedNavigationRules: ReadonlyArray<DiagnosticRule> = [
  typedRouteLinksAndNavRule,
];
