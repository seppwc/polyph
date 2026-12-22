import * as ts from "typescript";
import {
  getEnclosingMachineBuilderName,
  getNearestEnclosingMachineBuilder,
  getPropertyNameText,
  getRootIdentifierName,
  hasObjectProperty,
  isApiEndpointNode,
  isAssignmentOperator,
  isInsideDefineApiRun,
  isInsideEnterOrInvokeCallback,
  isInsideInvokeSrc,
  isInsideJsxExpressionWithoutFunction,
  isInsideMachineDefinition,
  isInsideViewBodyWithoutHandler,
  isInsideViewCallback,
  isQueryResultExpression,
  isUnresolvedType,
} from "../ast-predicates";
import type { DiagnosticContext, DiagnosticRule } from "./types";

const MUTATING_ARRAY_METHODS = new Set([
  "push",
  "pop",
  "shift",
  "unshift",
  "splice",
  "sort",
  "reverse",
]);

const VIEW_SIDE_EFFECT_GLOBALS = new Set(["setTimeout", "setInterval"]);

const VIEW_SIDE_EFFECT_MEMBERS = new Map<string, ReadonlySet<string>>([
  ["localStorage", new Set(["setItem", "removeItem", "clear"])],
  ["sessionStorage", new Set(["setItem", "removeItem", "clear"])],
  ["document", new Set(["write", "writeln"])],
]);

export const sideEffectOrApiOutsideInvokeRule: DiagnosticRule = {
  id: "POLYPH402",
  visit(node, ctx) {
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;

    if (ts.isPropertyAccessExpression(callee) && callee.name.text === "run") {
      if (!isInsideInvokeSrc(node) && !isInsideDefineApiRun(node)) {
        const target = callee.expression;
        const isApi = isApiEndpointNode(
          target,
          ctx.typeChecker,
          ctx.isLocalReadEndpoint,
          ctx.isLocalWriteEndpoint,
        );
        const isInViewOrMachineWithUnresolvedTarget =
          (isInsideViewCallback(node) || isInsideMachineDefinition(node)) &&
          isUnresolvedType(target, ctx.typeChecker);

        if (isApi || isInViewOrMachineWithUnresolvedTarget) {
          ctx.report(node, {
            code: "POLYPH402",
            severity: "error",
            message:
              'API endpoint ".run()" cannot be called outside machine "invoke".',
            why: "Side effects and API calls must run in machine invoke blocks so loading, cancellation, and error states are tracked.",
            fix: {
              description:
                "Move the API call into a state's invoke: { src, onDone, onError } block.",
              replacement:
                "invoke: { src: (ctx, env) => endpoint.run(...), onDone: ..., onError: ... }",
              target: node.getText(ctx.sourceFile),
            },
          });
        }
      }
      return;
    }

    if (
      ts.isPropertyAccessExpression(callee) &&
      callee.name.text === "go" &&
      ((ts.isIdentifier(callee.expression) && callee.expression.text === "nav") ||
        (ts.isPropertyAccessExpression(callee.expression) &&
          callee.expression.name.text === "nav"))
    ) {
      if (isInsideViewCallback(node)) {
        ctx.report(node, {
          code: "POLYPH402",
          severity: "error",
          message: '"nav.go()" cannot be called inside view.',
          why: "view must be pure; navigation side effects belong in machine enter or invoke transitions, or declarative <Link>.",
          fix: {
            description:
              "Move nav.go() into a state enter/invoke callback or use <Link to={...} />.",
            replacement: "<Link to={...} />",
            target: node.getText(ctx.sourceFile),
          },
        });
        return;
      }
      if (
        isInsideMachineDefinition(node) &&
        !isInsideEnterOrInvokeCallback(node)
      ) {
        ctx.report(node, {
          code: "POLYPH402",
          severity: "error",
          message:
            '"nav.go()" can only be called inside state "enter" or "invoke" callbacks.',
          why: "Navigation side effects are restricted to enter and invoke (src, onDone, onError) so transitions stay predictable.",
          fix: {
            description:
              "Move nav.go() into a state enter or invoke callback.",
            replacement: "enter: (_, env) => env.nav.go(...)",
            target: node.getText(ctx.sourceFile),
          },
        });
        return;
      }
    }

    if (isInsideViewBodyWithoutHandler(node)) {
      const isGlobalSideEffect =
        ts.isIdentifier(callee) && VIEW_SIDE_EFFECT_GLOBALS.has(callee.text);
      const isMemberSideEffect =
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        Boolean(
          VIEW_SIDE_EFFECT_MEMBERS.get(callee.expression.text)?.has(
            callee.name.text,
          ),
        );

      if (isGlobalSideEffect || isMemberSideEffect) {
        ctx.report(node, {
          code: "POLYPH402",
          severity: "error",
          message: `Side effect "${callee.getText(ctx.sourceFile)}()" is forbidden inside view.`,
          why: "view must be pure and run-once; move side effects into machine invoke or enter.",
          fix: {
            description: "Move the side effect into a machine invoke or enter callback.",
            replacement: "invoke: { src: async () => { ... }, onDone: ..., onError: ... }",
            target: node.getText(ctx.sourceFile),
          },
        });
      }
    }
  },
};

export const immutableCtxRule: DiagnosticRule = {
  id: "POLYPH404",
  visit(node, ctx) {
    if (
      ts.isBinaryExpression(node) &&
      isAssignmentOperator(node.operatorToken.kind)
    ) {
      const root = getRootIdentifierName(node.left);
      if (root === "ctx" || root === "stores") {
        ctx.report(node, {
          code: "POLYPH404",
          severity: "error",
          message: `Direct mutation of "${root}" is forbidden.`,
          why: "Machine ctx and stores must be updated immutably via transition assign callbacks.",
          fix: {
            description: "Return a partial ctx update from an assign callback.",
            replacement: "assign: (ctx) => ({ ... })",
            target: node.getText(ctx.sourceFile),
          },
        });
      }
      return;
    }

    if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken)
    ) {
      const root = getRootIdentifierName(node.operand);
      if (root === "ctx" || root === "stores") {
        ctx.report(node, {
          code: "POLYPH404",
          severity: "error",
          message: `Direct mutation of "${root}" is forbidden.`,
          why: "Machine ctx and stores must be updated immutably via transition assign callbacks.",
          fix: {
            description: "Return a partial ctx update from an assign callback.",
            replacement: "assign: (ctx) => ({ ... })",
            target: node.getText(ctx.sourceFile),
          },
        });
      }
      return;
    }

    if (ts.isDeleteExpression(node)) {
      const root = getRootIdentifierName(node.expression);
      if (root === "ctx" || root === "stores") {
        ctx.report(node, {
          code: "POLYPH404",
          severity: "error",
          message: `Direct deletion on "${root}" is forbidden.`,
          why: "Machine ctx and stores must be updated immutably via transition assign callbacks.",
          fix: {
            description: "Return a partial ctx update from an assign callback.",
            replacement: "assign: (ctx) => ({ ... })",
            target: node.getText(ctx.sourceFile),
          },
        });
      }
      return;
    }

    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      MUTATING_ARRAY_METHODS.has(node.expression.name.text)
    ) {
      const root = getRootIdentifierName(node.expression.expression);
      if (root === "ctx" || root === "stores") {
        ctx.report(node, {
          code: "POLYPH404",
          severity: "error",
          message: `Direct mutation of "${root}" via ".${node.expression.name.text}()" is forbidden.`,
          why: "Machine ctx and stores must be updated immutably via transition assign callbacks.",
          fix: {
            description: "Return a new array in a partial ctx update from an assign callback.",
            replacement: "assign: (ctx) => ({ ... })",
            target: node.getText(ctx.sourceFile),
          },
        });
      }
    }
  },
};

export const sendInJsxRule: DiagnosticRule = {
  id: "POLYPH406",
  visit(node, ctx) {
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    if (
      ts.isIdentifier(callee) &&
      callee.text === "send" &&
      isInsideViewBodyWithoutHandler(node)
    ) {
      const callText = node.getText(ctx.sourceFile);
      const firstArg = node.arguments[0];
      const replacement =
        isInsideJsxExpressionWithoutFunction(node) &&
        node.arguments.length === 1 &&
        firstArg &&
        ts.isStringLiteral(firstArg)
          ? `on(${firstArg.getText(ctx.sourceFile)})`
          : `() => ${callText}`;

      ctx.report(node, {
        code: "POLYPH406",
        severity: "error",
        message:
          '"send(...)" cannot be evaluated outside an event-handler body.',
        why: "Calling send() directly during view setup fires immediately instead of on user interaction.",
        fix: {
          description:
            'Use on("event") or wrap send(...) in an arrow function.',
          replacement,
          target: callText,
        },
      });
    }
  },
};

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
          description:
            "Read the query directly in view with query(endpoint, args).match(...).",
          replacement: "const data = query(endpoint, args);",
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

export const invokeOnErrorRule: DiagnosticRule = {
  id: "POLYPH410",
  visit(node, ctx) {
    if (!ts.isPropertyAssignment(node)) return;
    const propName = getPropertyNameText(node.name);
    if (
      propName === "invoke" &&
      ts.isObjectLiteralExpression(node.initializer) &&
      (hasObjectProperty(node.initializer, "src") ||
        hasObjectProperty(node.initializer, "onDone")) &&
      !hasObjectProperty(node.initializer, "onError")
    ) {
      ctx.report(node.initializer, {
        code: "POLYPH410",
        severity: "error",
        message: 'invoke block is missing required "onError" transition.',
        why: "Every async invoke must explicitly handle errors to prevent silent failures.",
        fix: {
          description: "Add an onError transition object.",
          replacement:
            "onError: { to: ..., assign: (_, env) => ({ error: env.error.message }) }",
          target: node.initializer.getText(ctx.sourceFile),
        },
      });
    }
  },
};

export const machineRules: ReadonlyArray<DiagnosticRule> = [
  sideEffectOrApiOutsideInvokeRule,
  immutableCtxRule,
  sendInJsxRule,
  queryInMachineCtxRule,
  queryInStoreRule,
  invokeOnErrorRule,
];
