import * as ts from "typescript";
import { isApiEndpointNode, isUnresolvedType } from "../ast/api-query-types";
import {
  isInsideDefineApiRun,
  isInsideEnterOrInvokeCallback,
  isInsideInvokeSrc,
  isInsideMachineDefinition,
  isInsideViewBodyWithoutHandler,
  isInsideViewCallback,
} from "../ast/polyph-scopes";
import {
  getPropertyNameText,
  getRootIdentifierName,
  hasObjectProperty,
  isAssignmentOperator,
} from "../ast/ts-ast";
import type { DiagnosticRule } from "./types";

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
            description:
              "Move the side effect into a machine invoke or enter callback.",
            replacement:
              "invoke: { src: async () => { ... }, onDone: ..., onError: ... }",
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
            description:
              "Return a new array in a partial ctx update from an assign callback.",
            replacement: "assign: (ctx) => ({ ... })",
            target: node.getText(ctx.sourceFile),
          },
        });
      }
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
  invokeOnErrorRule,
];
