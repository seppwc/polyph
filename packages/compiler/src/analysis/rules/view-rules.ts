import * as ts from "typescript";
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
        return ts.isJsxAttribute(attr) && attr.name.text === "key";
      });
      if (!hasKeyOrSpread) {
        ctx.report(node, {
          code: "POLYPH610",
          severity: "error",
          message: '<Each> is missing required "key" prop.',
          why: "List rendering requires an explicit key extractor for stable DOM reconciliation.",
          fix: {
            description: "Add key={(item) => item.id} to <Each>.",
            replacement: "<Each items={items} key={(item) => item.id}>",
            target: node.getText(ctx.sourceFile),
          },
        });
      }
    }
  },
};

export const viewRules: ReadonlyArray<DiagnosticRule> = [eachKeyPropRule];
