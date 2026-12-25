import * as ts from "typescript";
import type { DiagnosticContext, DiagnosticRule } from "./types";

type JsxTag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

const NAMING_ATTRIBUTES = ["aria-label", "aria-labelledby", "title"];
const ELEMENTS_NAMED_BY_CONTENT = new Set(["button", "a", "Link"]);
const LABELLED_ELEMENTS = new Set(["input", "select", "textarea"]);
const INPUT_TYPES_WITHOUT_LABEL = new Set([
  "hidden",
  "submit",
  "reset",
  "button",
  "image",
]);

export const accessibilityRule: DiagnosticRule = {
  id: "POLYPH620",
  visit(node, ctx) {
    if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) {
      return;
    }
    if (!ts.isIdentifier(node.tagName)) return;
    const tagName = node.tagName.text;

    if (tagName === "img" && !hasAttribute(node, ["alt"])) {
      report(node, ctx, {
        message: "<img> has no alt text.",
        why: "Screen readers announce the file name when alt is missing.",
        description: 'Describe the image in alt, or use alt="" if it is decorative.',
        replacement: 'alt="..."',
      });
    } else if (ELEMENTS_NAMED_BY_CONTENT.has(tagName)) {
      if (hasAttribute(node, NAMING_ATTRIBUTES) || hasNamingContent(node)) {
        return;
      }
      report(node, ctx, {
        message: `<${tagName}> has no accessible name.`,
        why: "Screen readers, voice control and example steps find controls by name.",
        description: "Add text content, or aria-label for an icon.",
        replacement: 'aria-label="..."',
      });
    } else if (LABELLED_ELEMENTS.has(tagName) && !isLabelled(node, ctx)) {
      report(node, ctx, {
        message: `<${tagName}> has no label.`,
        why: "A placeholder is not a label: it disappears on input and is not announced reliably.",
        description: "Wrap it in a <label>, or add aria-label.",
        replacement: 'aria-label="..."',
      });
    }
  },
};

function report(
  node: JsxTag,
  ctx: DiagnosticContext,
  problem: {
    readonly message: string;
    readonly why: string;
    readonly description: string;
    readonly replacement: string;
  },
): void {
  ctx.report(node, {
    code: "POLYPH620",
    severity: "warning",
    message: problem.message,
    why: problem.why,
    fix: {
      kind: "hint",
      description: problem.description,
      replacement: problem.replacement,
      target: node.getText(ctx.sourceFile),
    },
  });
}

function findAttribute(tag: JsxTag, name: string): ts.JsxAttribute | undefined {
  return tag.attributes.properties.find(
    (attribute): attribute is ts.JsxAttribute =>
      ts.isJsxAttribute(attribute) && attribute.name.getText() === name,
  );
}

/** Spread attributes may contain anything, except `form.field(...)`. */
function hasAttribute(tag: JsxTag, names: ReadonlyArray<string>): boolean {
  return (
    names.some((name) => findAttribute(tag, name)) ||
    tag.attributes.properties.some(
      (attribute) =>
        ts.isJsxSpreadAttribute(attribute) &&
        !isFormField(attribute.expression),
    )
  );
}

function isFormField(expression: ts.Expression): boolean {
  return (
    ts.isCallExpression(expression) &&
    ts.isPropertyAccessExpression(expression.expression) &&
    expression.expression.name.text === "field"
  );
}

function hasNamingContent(tag: JsxTag): boolean {
  return (
    ts.isJsxOpeningElement(tag) && tag.parent.children.some(providesText)
  );
}

function providesText(child: ts.JsxChild): boolean {
  if (ts.isJsxText(child)) return child.text.trim() !== "";
  if (ts.isJsxExpression(child)) return child.expression !== undefined;
  if (ts.isJsxFragment(child)) return child.children.some(providesText);
  const tag = ts.isJsxElement(child) ? child.openingElement : child;
  const isComponent = /^[A-Z]/.test(tag.tagName.getText());
  return (
    isComponent ||
    hasAttribute(tag, ["aria-label", "alt"]) ||
    (ts.isJsxElement(child) && child.children.some(providesText))
  );
}

function isLabelled(tag: JsxTag, ctx: DiagnosticContext): boolean {
  const type = findAttribute(tag, "type")?.initializer;
  if (type && ts.isStringLiteral(type) && INPUT_TYPES_WITHOUT_LABEL.has(type.text)) {
    return true;
  }
  if (hasAttribute(tag, NAMING_ATTRIBUTES)) return true;

  let ancestor: ts.Node | undefined = tag.parent;
  while (ancestor) {
    if (
      ts.isJsxElement(ancestor) &&
      ancestor.openingElement.tagName.getText() === "label"
    ) {
      return true;
    }
    ancestor = ancestor.parent;
  }

  const id = findAttribute(tag, "id")?.initializer?.getText(ctx.sourceFile);
  return id !== undefined && hasLabelFor(ctx.sourceFile, id);
}

function hasLabelFor(sourceFile: ts.SourceFile, id: string): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (
      ts.isJsxOpeningElement(node) &&
      node.tagName.getText() === "label" &&
      ["for", "htmlFor"].some(
        (name) =>
          findAttribute(node, name)?.initializer?.getText(sourceFile) === id,
      )
    ) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}
