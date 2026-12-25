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

const HOOK_ALTERNATIVES: ReadonlyMap<string, string> = new Map([
  ["useState", 'Keep the value in "ctx" and change it with an event whose transition has "assign".'],
  ["useReducer", 'Model the reducer as "states" and "on" transitions.'],
  ["useEffect", 'Load data with "queries" or "invoke". For DOM libraries, timers and sockets, use "connect", which returns its cleanup.'],
  ["useRef", 'Name the element with ref={ref("name")} and use it in "connect".'],
  ["useMemo", 'Compute the value in a plain "const"; the compiler memoizes it.'],
  ["useCallback", "Use a plain function; views run once, so it keeps its identity."],
  ["useContext", 'List the shared store in "stores".'],
  ["createContext", "Share state with store(...)."],
]);

const REACT_JSX_ATTR_REPLACEMENTS: ReadonlyMap<string, string> = new Map([
  ["className", "class"],
  ["htmlFor", "for"],
  ["defaultValue", "value"],
  ["defaultChecked", "checked"],
]);

const SVG_CAMEL_ATTR_REPLACEMENTS: ReadonlyMap<string, string> = new Map([
  ["fillRule", "fill-rule"],
  ["fillOpacity", "fill-opacity"],
  ["clipRule", "clip-rule"],
  ["clipPath", "clip-path"],
  ["strokeWidth", "stroke-width"],
  ["strokeLinecap", "stroke-linecap"],
  ["strokeLinejoin", "stroke-linejoin"],
  ["strokeDasharray", "stroke-dasharray"],
  ["strokeDashoffset", "stroke-dashoffset"],
  ["strokeOpacity", "stroke-opacity"],
  ["stopColor", "stop-color"],
  ["stopOpacity", "stop-opacity"],
  ["textAnchor", "text-anchor"],
  ["dominantBaseline", "dominant-baseline"],
  ["fontFamily", "font-family"],
  ["fontSize", "font-size"],
  ["fontWeight", "font-weight"],
]);

const SVG_TAG_NAMES = new Set([
  "svg",
  "path",
  "circle",
  "rect",
  "line",
  "polygon",
  "polyline",
  "ellipse",
  "g",
  "defs",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "mask",
  "pattern",
  "text",
  "tspan",
  "use",
  "symbol",
  "marker",
  "filter",
]);

const NON_TEXT_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "file",
  "range",
  "color",
  "hidden",
  "submit",
  "button",
  "reset",
]);

function getInputTypeLiteral(
  element: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
): string | undefined {
  for (const prop of element.attributes.properties) {
    if (
      ts.isJsxAttribute(prop) &&
      ts.isIdentifier(prop.name) &&
      prop.name.text === "type" &&
      prop.initializer &&
      ts.isStringLiteral(prop.initializer)
    ) {
      return prop.initializer.text.toLowerCase();
    }
  }
  return undefined;
}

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
          kind: "hint",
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
            kind: "hint",
            description:
              HOOK_ALTERNATIVES.get(name) ??
              `Replace ${name}() with ctx and transitions.`,
            replacement: "send(...)",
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
              kind: "hint",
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
          kind: "hint",
          description:
            'Send an event with () => send("event") and handle the async call in machine invoke.',
          replacement: '() => send("submit")',
          target: node.getText(ctx.sourceFile),
        },
      });
      return;
    }

    if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name)) {
      const attrName = node.name.text;
      const element = node.parent?.parent;
      if (
        !element ||
        (!ts.isJsxOpeningElement(element) &&
          !ts.isJsxSelfClosingElement(element)) ||
        !ts.isIdentifier(element.tagName)
      ) {
        return;
      }

      const tagName = element.tagName.text;
      const isIntrinsic = /^[a-z]/.test(tagName) || SVG_TAG_NAMES.has(tagName);
      if (!isIntrinsic) {
        return;
      }

      if (attrName === "dangerouslySetInnerHTML") {
        ctx.report(node.name, {
          code: "POLYPH560",
          severity: "error",
          message:
            'React prop "dangerouslySetInnerHTML" is not supported in Polyph.',
          why: 'Polyph compiles JSX with dom-expressions; use "innerHTML" instead of React\'s dangerouslySetInnerHTML.',
          fix: {
            kind: "hint",
            description: "Replace dangerouslySetInnerHTML with innerHTML.",
            replacement: "innerHTML",
            target: attrName,
          },
        });
        return;
      }

      const reactAttrReplacement = REACT_JSX_ATTR_REPLACEMENTS.get(attrName);
      if (reactAttrReplacement) {
        ctx.report(node.name, {
          code: "POLYPH560",
          severity: "warning",
          message: `React JSX attribute "${attrName}" used; prefer "${reactAttrReplacement}" in Polyph.`,
          why: `Polyph uses native DOM attribute names ("${reactAttrReplacement}") instead of React aliases.`,
          fix: {
            kind: "safe",
            description: `Replace "${attrName}" with "${reactAttrReplacement}".`,
            replacement: reactAttrReplacement,
            target: attrName,
          },
        });
        return;
      }

      if (attrName === "onChange") {
        const inputType =
          tagName === "input" ? getInputTypeLiteral(element) : undefined;
        const isTextInput =
          tagName === "textarea" ||
          (tagName === "input" &&
            (!inputType || !NON_TEXT_INPUT_TYPES.has(inputType)));

        if (isTextInput) {
          ctx.report(node.name, {
            code: "POLYPH560",
            severity: "warning",
            message:
              'Use "onInput" instead of "onChange" on text inputs in Polyph.',
            why: 'Polyph uses native DOM event semantics where "onChange" fires only on blur/commit, whereas "onInput" fires on every keystroke.',
            fix: {
              kind: "safe",
              description: 'Replace "onChange" with "onInput".',
              replacement: "onInput",
              target: attrName,
            },
          });
          return;
        }
      }

      if (SVG_TAG_NAMES.has(tagName)) {
        const svgAttrReplacement = SVG_CAMEL_ATTR_REPLACEMENTS.get(attrName);
        if (svgAttrReplacement) {
          ctx.report(node.name, {
            code: "POLYPH560",
            severity: "warning",
            message: `CamelCase SVG attribute "${attrName}" used; use "${svgAttrReplacement}" in Polyph.`,
            why: "dom-expressions expects kebab-case SVG presentation attributes so they apply reliably to SVG DOM elements.",
            fix: {
              kind: "safe",
              description: `Replace "${attrName}" with "${svgAttrReplacement}".`,
              replacement: svgAttrReplacement,
              target: attrName,
            },
          });
        }
      }
    }
  },
};
