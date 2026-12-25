import * as ts from "typescript";
import { isInsideMachineDefinition } from "../../ast/polyph-scopes";
import {
  getPropertyChain,
  getPropertyNameText,
  isStringLikeExpression,
} from "../../ast/ts-ast";
import type { CollectedRouteTable } from "../../route-ast";
import type { DiagnosticContext, DiagnosticRule } from "../types";

function isStateRedirectNode(
  node: ts.Node,
): node is ts.PropertyAssignment | ts.MethodDeclaration {
  if (!ts.isPropertyAssignment(node) && !ts.isMethodDeclaration(node)) {
    return false;
  }
  if (getPropertyNameText(node.name) !== "redirect") {
    return false;
  }
  const stateObj = node.parent;
  if (!ts.isObjectLiteralExpression(stateObj)) return false;
  const stateProp = stateObj.parent;
  if (!ts.isPropertyAssignment(stateProp)) return false;
  const statesObj = stateProp.parent;
  if (!ts.isObjectLiteralExpression(statesObj)) return false;
  const statesProp = statesObj.parent;
  if (
    !ts.isPropertyAssignment(statesProp) ||
    getPropertyNameText(statesProp.name) !== "states"
  ) {
    return false;
  }
  return isInsideMachineDefinition(statesProp);
}

function collectReturnExpressions(
  body: ts.Block,
): ReadonlyArray<ts.Expression> {
  const results: ts.Expression[] = [];
  const visitStmt = (n: ts.Node): void => {
    if (ts.isFunctionLike(n)) return;
    if (ts.isReturnStatement(n) && n.expression) {
      results.push(n.expression);
      return;
    }
    ts.forEachChild(n, visitStmt);
  };
  ts.forEachChild(body, visitStmt);
  return results;
}

function collectStringLikeRedirectTargets(
  expr: ts.Expression,
  typeChecker: ts.TypeChecker,
): ReadonlyArray<ts.Expression> {
  let current = expr;
  while (ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }

  if (ts.isConditionalExpression(current)) {
    return [
      ...collectStringLikeRedirectTargets(current.whenTrue, typeChecker),
      ...collectStringLikeRedirectTargets(current.whenFalse, typeChecker),
    ];
  }

  if (
    ts.isBinaryExpression(current) &&
    (current.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
      current.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
      current.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
  ) {
    return [
      ...collectStringLikeRedirectTargets(current.left, typeChecker),
      ...collectStringLikeRedirectTargets(current.right, typeChecker),
    ];
  }

  if (isStringLikeExpression(current, typeChecker)) {
    return [current];
  }

  const type = typeChecker.getTypeAtLocation(current);
  if (
    type.isUnion() &&
    type.types.some(
      (part) => (part.flags & (ts.TypeFlags.String | ts.TypeFlags.StringLiteral)) !== 0,
    )
  ) {
    return [current];
  }

  return [];
}

function validateRouteCallArgs(
  node: ts.CallExpression,
  arg: ts.Expression | undefined,
  routeName: string,
  info: { readonly requiredParams: ReadonlySet<string>; readonly allParams: ReadonlySet<string> },
  formatReplacement: (paramsObjectText: string) => string,
  ctx: DiagnosticContext,
): void {
  if (!arg) {
    if (info.requiredParams.size > 0) {
      const missing = Array.from(info.requiredParams).join(", ");
      const paramsSnippet = `{ ${Array.from(info.requiredParams).map((p) => `${p}: ""`).join(", ")} }`;
      ctx.report(node, {
        code: "POLYPH310",
        severity: "error",
        message: `Route "${routeName}" is missing required params: ${missing}.`,
        why: "Typed route helpers require all declared path params to prevent broken URLs.",
        fix: {
          kind: "hint",
          description: `Pass required params { ${Array.from(info.requiredParams).map((p) => `${p}: ...`).join(", ")} }.`,
          replacement: formatReplacement(paramsSnippet),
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
            kind: "hint",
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
            kind: "hint",
            description: `Provide missing params: ${missing.join(", ")}.`,
            replacement: `{ ${missing.map((p) => `${p}: ...`).join(", ")} }`,
            target: arg.getText(ctx.sourceFile),
          },
        });
      }
    }
  }
}

function isInsideRouteGuard(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (
      (ts.isPropertyAssignment(current) || ts.isMethodDeclaration(current)) &&
      getPropertyNameText(current.name) === "guard"
    ) {
      const configObj = current.parent;
      if (
        ts.isObjectLiteralExpression(configObj) &&
        ts.isCallExpression(configObj.parent) &&
        ts.isIdentifier(configObj.parent.expression) &&
        configObj.parent.expression.text === "route"
      ) {
        return true;
      }
    }
    current = current.parent;
  }
  return false;
}

function checkGuardRedirectCall(
  node: ts.CallExpression,
  tables: ReadonlyArray<CollectedRouteTable>,
  ctx: DiagnosticContext,
): boolean {
  if (
    !ts.isIdentifier(node.expression) ||
    node.expression.text !== "redirect" ||
    !isInsideRouteGuard(node)
  ) {
    return false;
  }

  const firstArg = node.arguments[0];
  if (
    !firstArg ||
    (!ts.isStringLiteral(firstArg) &&
      !ts.isNoSubstitutionTemplateLiteral(firstArg))
  ) {
    return true;
  }

  const routeName = firstArg.text;
  for (const table of tables) {
    const info = table.routes.get(routeName);
    if (!info) continue;
    validateRouteCallArgs(
      node,
      node.arguments[1],
      routeName,
      info,
      (paramsSnippet) => `redirect("${routeName}", ${paramsSnippet})`,
      ctx,
    );
    return true;
  }

  ctx.report(firstArg, {
    code: "POLYPH310",
    severity: "error",
    message: `Unknown route "${routeName}" in guard "redirect()".`,
    why: "Guard redirects must reference a declared route in routes().",
    fix: {
      kind: "hint",
      description: "Replace with a valid route name from routes().",
      replacement: `"${Array.from(tables[0]?.routes.keys() ?? ["home"])[0]}"`,
      target: firstArg.getText(ctx.sourceFile),
    },
  });
  return true;
}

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

    validateRouteCallArgs(
      node,
      node.arguments[0],
      routeName,
      info,
      (paramsSnippet) => `${rootIdent}.${routeName}(${paramsSnippet})`,
      ctx,
    );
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
        } else if (ts.isIdentifier(attr.name) && attr.name.text === "to") {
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
            kind: "hint",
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
              kind: "hint",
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
              kind: "hint",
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

    // 2. Check state.redirect: <RouteRef> or () => <RouteRef>
    if (isStateRedirectNode(node)) {
      const candidateExprs: ts.Expression[] = [];

      if (ts.isMethodDeclaration(node)) {
        if (node.body) {
          candidateExprs.push(...collectReturnExpressions(node.body));
        }
      } else {
        const init = node.initializer;
        if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
          if (ts.isBlock(init.body)) {
            candidateExprs.push(...collectReturnExpressions(init.body));
          } else {
            candidateExprs.push(init.body);
          }
        } else {
          candidateExprs.push(init);
        }
      }

      for (const candidate of candidateExprs) {
        const badTargets = collectStringLikeRedirectTargets(
          candidate,
          ctx.typeChecker,
        );
        for (const targetExpr of badTargets) {
          ctx.report(targetExpr, {
            code: "POLYPH310",
            severity: "error",
            message:
              'Raw URL string in "redirect" is forbidden; use a typed route helper.',
            why: "Polyph forbids stringly-typed URLs so broken routes and missing params fail at compile time.",
            fix: {
              kind: "hint",
              description: "Replace the raw URL string with a routes() helper call.",
              replacement: "appRoutes.home()",
              target: targetExpr.getText(ctx.sourceFile),
            },
          });
        }
      }
      return;
    }

    if (!ts.isCallExpression(node)) return;

    // 3. Check guard redirect(...) and route helper calls against local routes(...) tables
    if (ctx.routeTables.length > 0) {
      if (checkGuardRedirectCall(node, ctx.routeTables, ctx)) {
        return;
      }
      checkRouteHelperCall(node, ctx.routeTables, ctx);
    }
  },
};

export const typedNavigationRules: ReadonlyArray<DiagnosticRule> = [
  typedRouteLinksAndNavRule,
];
