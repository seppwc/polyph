import * as ts from "typescript";
import {
  getPropertyNameText,
  getRootIdentifierName,
  hasObjectProperty,
  isAssignmentOperator,
  isInsideJsxExpressionWithoutFunction,
} from "../ast-predicates";
import type { DiagnosticRule } from "./types";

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
      isInsideJsxExpressionWithoutFunction(node)
    ) {
      const callText = node.getText(ctx.sourceFile);
      const firstArg = node.arguments[0];
      const replacement =
        node.arguments.length === 1 && firstArg && ts.isStringLiteral(firstArg)
          ? `on(${firstArg.getText(ctx.sourceFile)})`
          : `() => ${callText}`;

      ctx.report(node, {
        code: "POLYPH406",
        severity: "error",
        message:
          '"send(...)" cannot be evaluated directly in a JSX expression.',
        why: "Calling send() directly in a JSX prop fires immediately during view setup instead of on user interaction.",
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
  immutableCtxRule,
  sendInJsxRule,
  invokeOnErrorRule,
];
