import * as ts from "typescript";
import { isInsideMachineDefinition } from "../../ast/polyph-scopes";
import { getPropertyNameText } from "../../ast/ts-ast";
import { createSpan, type DiagnosticRule } from "../types";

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

/** Keys whose value has the same shape in Polyph. */
const RENAME_ONLY_KEYS = new Set(["cond", "target", "context"]);

export const xstateHabitsRule: DiagnosticRule = {
  id: "POLYPH560",
  visit(node, ctx) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;

      if (ts.isIdentifier(callee) && callee.text === "createMachine") {
        ctx.report(node, {
          code: "POLYPH560",
          severity: "error",
          message: 'XState "createMachine()" is not supported in Polyph.',
          why: "Use component(), machine(), or store() from polyph.",
          fix: {
            kind: "hint",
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
            kind: "hint",
            description:
              "Use an assign callback property on the transition object.",
            replacement: "assign: (ctx, env) => ({ ... })",
            target: node.getText(ctx.sourceFile),
          },
        });
      }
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
            kind: RENAME_ONLY_KEYS.has(propName) ? "safe" : "hint",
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
