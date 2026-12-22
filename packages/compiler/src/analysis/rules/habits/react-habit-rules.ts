import * as ts from "typescript";
import { isInsideViewCallback } from "../../ast/polyph-scopes";
import { functionReturnsJsx } from "../../ast/ts-ast";
import type { DiagnosticRule } from "../types";

const REACT_HABIT_HOOKS = new Set([
  "useState",
  "useEffect",
  "useMemo",
  "useCallback",
  "useRef",
  "useReducer",
  "useContext",
  "createContext",
  "setState",
]);

export const reactHabitsRule: DiagnosticRule = {
  id: "POLYPH560",
  visit(node, ctx) {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text === "react"
    ) {
      ctx.report(node, {
        code: "POLYPH560",
        severity: "error",
        message: "React import detected in Polyph file.",
        why: "Polyph uses its own signal-based component runtime from polyph, not React.",
        fix: {
          description: "Remove React import and use polyph primitives.",
          replacement: 'import { component, t } from "polyph";',
          target: node.getText(ctx.sourceFile),
        },
      });
      return;
    }

    if (ts.isCallExpression(node)) {
      const callee = node.expression;

      if (
        (ts.isIdentifier(callee) && REACT_HABIT_HOOKS.has(callee.text)) ||
        (ts.isPropertyAccessExpression(callee) && callee.name.text === "setState")
      ) {
        const name = ts.isIdentifier(callee) ? callee.text : "setState";
        ctx.report(node, {
          code: "POLYPH560",
          severity: "error",
          message: `React API "${name}()" is not supported in Polyph.`,
          why: "Polyph views run once without React hooks or setState; use machine ctx, states, and invoke instead.",
          fix: {
            description: `Replace ${name}() with machine ctx, transitions, or invoke.`,
            replacement: "ctx",
            target: node.getText(ctx.sourceFile),
          },
        });
      }

      if (
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === "map" &&
        node.arguments.length >= 1 &&
        isInsideViewCallback(node)
      ) {
        const callback = node.arguments[0];
        if (
          callback &&
          (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) &&
          functionReturnsJsx(callback)
        ) {
          ctx.report(node, {
            code: "POLYPH560",
            severity: "error",
            message:
              "Array .map() returning JSX is not allowed in Polyph views.",
            why: "Polyph views run once and require <Each items={...} key={...}> for keyed reactive lists.",
            fix: {
              description: "Replace .map(...) with <Each items={...} key={...}>.",
              replacement:
                "<Each items={items} key={(item) => item.id}>{(item) => ...}</Each>",
              target: node.getText(ctx.sourceFile),
            },
          });
        }
      }
      return;
    }

    if (
      (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) &&
      ts.isJsxExpression(node.parent) &&
      ts.isJsxAttribute(node.parent.parent) &&
      isInsideViewCallback(node)
    ) {
      ctx.report(node, {
        code: "POLYPH560",
        severity: "error",
        message: "Async JSX event handler is not allowed in Polyph views.",
        why: "Polyph views do not run async submit/click handlers; dispatch an event to the machine and run async work in invoke.",
        fix: {
          description:
            'Send an event with on("event") and handle the async call in machine invoke.',
          replacement: 'on("submit")',
          target: node.getText(ctx.sourceFile),
        },
      });
    }
  },
};
