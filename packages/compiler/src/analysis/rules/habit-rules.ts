import * as ts from "typescript";
import {
  functionReturnsJsx,
  getPropertyNameText,
  isInsideMachineDefinition,
  isInsideViewCallback,
} from "../ast-predicates";
import { createSpan, type DiagnosticRule } from "./types";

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

const XSTATE_HABIT_KEYS = new Set([
  "cond",
  "services",
  "actions",
  "target",
  "context",
]);

const XSTATE_KEY_SUGGESTIONS: Record<string, string> = {
  cond: "guard",
  services: "invoke",
  actions: "assign",
  target: "to",
  context: "ctx",
};

export const reactAndXStateHabitsRule: DiagnosticRule = {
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
        why: "Polyph uses its own signal-based component runtime from @polyph/core, not React.",
        fix: {
          description: "Remove React import and use @polyph/core primitives.",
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

      if (ts.isIdentifier(callee) && callee.text === "createMachine") {
        ctx.report(node, {
          code: "POLYPH560",
          severity: "error",
          message: 'XState "createMachine()" is not supported in Polyph.',
          why: "Use component(), machine(), or store() from @polyph/core.",
          fix: {
            description:
              "Replace createMachine(...) with machine(...) or component(...).",
            replacement: "machine",
            span: createSpan(ctx.sourceFile, callee),
            target: callee.getText(ctx.sourceFile),
          },
        });
      }

      if (
        ts.isIdentifier(callee) &&
        callee.text === "assign" &&
        isInsideMachineDefinition(node)
      ) {
        ctx.report(node, {
          code: "POLYPH560",
          severity: "error",
          message:
            'XState "assign(...)" helper call is not supported in Polyph.',
          why: "Polyph transitions use an assign property callback: assign: (ctx, env) => ({ ... }).",
          fix: {
            description: "Use an assign callback property on the transition object.",
            replacement: "assign: (ctx, env) => ({ ... })",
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
      return;
    }

    if (ts.isPropertyAssignment(node)) {
      const propName = getPropertyNameText(node.name);
      if (
        propName &&
        XSTATE_HABIT_KEYS.has(propName) &&
        isInsideMachineDefinition(node)
      ) {
        const replacement = XSTATE_KEY_SUGGESTIONS[propName] ?? propName;
        const description =
          propName === "actions"
            ? 'Rename "actions" to "assign" (or "enter" / "exit").'
            : `Rename "${propName}" to "${replacement}".`;
        ctx.report(node.name, {
          code: "POLYPH560",
          severity: "error",
          message: `XState key "${propName}" is not valid in Polyph.`,
          why: `Polyph uses "${replacement}" instead of XState's "${propName}".`,
          fix: {
            description,
            replacement,
            span: createSpan(ctx.sourceFile, node.name),
            target: propName,
          },
        });
      }
    }
  },
};

export const habitRules: ReadonlyArray<DiagnosticRule> = [
  reactAndXStateHabitsRule,
];
