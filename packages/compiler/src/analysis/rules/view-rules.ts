import * as ts from "typescript";
import {
  isInsideViewBodyWithoutHandler,
} from "../ast/polyph-scopes";
import type { DiagnosticRule } from "./types";

export const eachKeyPropRule: DiagnosticRule = {
  id: "POLYPH610",
  visit(node, ctx) {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      ts.isIdentifier(node.tagName) &&
      node.tagName.text === "Each"
    ) {
      const hasKeyOrSpread = node.attributes.properties.some((attr) => {
        if (ts.isJsxSpreadAttribute(attr)) return true;
        return ts.isJsxAttribute(attr) && ts.isIdentifier(attr.name) && attr.name.text === "key";
      });
      if (!hasKeyOrSpread) {
        ctx.report(node, {
          code: "POLYPH610",
          severity: "error",
          message: '<Each> is missing required "key" prop.',
          why: "List rendering requires an explicit key extractor for stable DOM reconciliation.",
          fix: {
            kind: "hint",
            description: "Add key={(item) => item.id} to <Each>.",
            replacement: "<Each items={items} key={(item) => item.id}>",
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
      const replacement = `() => ${callText}`;

      ctx.report(node, {
        code: "POLYPH406",
        severity: "error",
        message:
          '"send(...)" cannot be evaluated outside an event-handler body.',
        why: "Calling send() directly during view setup fires immediately instead of on user interaction.",
        fix: {
          kind: "safe",
          description:
            'Wrap send(...) in an arrow function, e.g. () => send("event").',
          replacement,
          target: callText,
        },
      });
    }
  },
};

export const viewRules: ReadonlyArray<DiagnosticRule> = [
  eachKeyPropRule,
  sendInJsxRule,
];
