import * as ts from "typescript";
import { isApiEndpointNode, isUnresolvedType } from "../ast/api-query-types";
import {
  getNearestEnclosingMachineBuilder,
  isInsideQueryEndpointRun,
  isInsideInvokeRun,
  isInsideMachineDefinition,
  isInsideViewBodyWithoutHandler,
  isInsideViewCallback,
  isMachineValueReference,
  MACHINE_BUILDERS,
} from "../ast/polyph-scopes";
import {
  getPropertyNameText,
  getPropertyValue,
  getRootIdentifier,
  hasObjectProperty,
  isAssignmentOperator,
} from "../ast/ts-ast";
import { suggestName } from "../suggest-name";
import type { DiagnosticRule, DiagnosticSpec } from "./types";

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
      const enclosingBuilder = getNearestEnclosingMachineBuilder(node);
      const inComponent = enclosingBuilder === "component";
      if (
        inComponent ||
        (!isInsideInvokeRun(node) && !isInsideQueryEndpointRun(node))
      ) {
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
            message: inComponent
              ? 'API endpoint ".run()" cannot be called inside a component.'
              : 'API endpoint ".run()" cannot be called outside machine "invoke".',
            why: inComponent
              ? "Components bind endpoints declaratively in queries or invoke.run using bare endpoints or endpoint.from(...)."
              : "Side effects and API calls must run in machine invoke blocks so loading, cancellation, and error states are tracked.",
            fix: {
              kind: "hint",
              description: inComponent
                ? "Pass the endpoint directly or via endpoint.from(...) to invoke.run or component queries."
                : "Move the API call into a state's invoke: { run, onDone, onError } block.",
              replacement: inComponent
                ? "invoke: { run: endpoint.from(({ props, ctx, event }) => ...), onDone: ..., onError: ... }"
                : "invoke: { run: endpoint.from(({ props, ctx, event }) => ...), onDone: ..., onError: ... }",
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
          why: "view must be pure; use <Link to={...} /> for user navigation or state.redirect for post-transition redirects.",
          fix: {
            kind: "hint",
            description:
              "Use <Link to={...} /> in view or state.redirect on a machine state.",
            replacement: "<Link to={...} />",
            target: node.getText(ctx.sourceFile),
          },
        });
        return;
      }
      if (isInsideMachineDefinition(node)) {
        ctx.report(node, {
          code: "POLYPH402",
          severity: "error",
          message:
            '"nav.go()" is not supported in machine callbacks; use "redirect" on the state instead.',
          why: "Polyph uses declarative state.redirect instead of imperative nav.go() calls.",
          fix: {
            kind: "hint",
            description:
              "Replace env.nav.go(...) with a declarative redirect on the state.",
            replacement: "redirect: () => appRoutes.home()",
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
              kind: "hint",
              description:
                "Move the side effect into a machine invoke or enter callback.",
              replacement:
                "invoke: { run: async () => { ... }, onDone: ..., onError: ... }",
              target: node.getText(ctx.sourceFile),
            },
        });
      }
    }
  },
};

/** Returns `"ctx"` or `"stores"` when `target` belongs to that machine value. */
function findMutatedMachineValue(
  target: ts.Expression,
  typeChecker: ts.TypeChecker,
): string | undefined {
  const root = getRootIdentifier(target);
  if (!root || (root.text !== "ctx" && root.text !== "stores")) {
    return undefined;
  }
  return isMachineValueReference(root, typeChecker) ? root.text : undefined;
}

export const immutableCtxRule: DiagnosticRule = {
  id: "POLYPH404",
  visit(node, ctx) {
    if (
      ts.isBinaryExpression(node) &&
      isAssignmentOperator(node.operatorToken.kind)
    ) {
      const root = findMutatedMachineValue(node.left, ctx.typeChecker);
      if (root) {
        ctx.report(node, {
          code: "POLYPH404",
          severity: "error",
          message: `Direct mutation of "${root}" is forbidden.`,
          why: "Machine ctx and stores must be updated immutably via transition assign callbacks.",
          fix: {
            kind: "hint",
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
      const root = findMutatedMachineValue(node.operand, ctx.typeChecker);
      if (root) {
        ctx.report(node, {
          code: "POLYPH404",
          severity: "error",
          message: `Direct mutation of "${root}" is forbidden.`,
          why: "Machine ctx and stores must be updated immutably via transition assign callbacks.",
          fix: {
            kind: "hint",
            description: "Return a partial ctx update from an assign callback.",
            replacement: "assign: (ctx) => ({ ... })",
            target: node.getText(ctx.sourceFile),
          },
        });
      }
      return;
    }

    if (ts.isDeleteExpression(node)) {
      const root = findMutatedMachineValue(node.expression, ctx.typeChecker);
      if (root) {
        ctx.report(node, {
          code: "POLYPH404",
          severity: "error",
          message: `Direct deletion on "${root}" is forbidden.`,
          why: "Machine ctx and stores must be updated immutably via transition assign callbacks.",
          fix: {
            kind: "hint",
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
      const root = findMutatedMachineValue(node.expression.expression, ctx.typeChecker);
      if (root) {
        ctx.report(node, {
          code: "POLYPH404",
          severity: "error",
          message: `Direct mutation of "${root}" via ".${node.expression.name.text}()" is forbidden.`,
          why: "Machine ctx and stores must be updated immutably via transition assign callbacks.",
          fix: {
            kind: "hint",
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
      (hasObjectProperty(node.initializer, "run") ||
        hasObjectProperty(node.initializer, "onDone")) &&
      !hasObjectProperty(node.initializer, "onError")
    ) {
      ctx.report(node.initializer, {
        code: "POLYPH410",
        severity: "error",
        message: 'invoke block is missing required "onError" transition.',
        why: "Every async invoke must explicitly handle errors to prevent silent failures.",
        fix: {
          kind: "hint",
          description: "Add an onError transition object.",
          replacement:
            "onError: { to: ..., assign: (_, env) => ({ error: env.error.message }) }",
          target: node.initializer.getText(ctx.sourceFile),
        },
      });
    }
  },
};

function collectDeclaredEvents(
  defObj: ts.ObjectLiteralExpression,
  typeChecker: ts.TypeChecker,
): ReadonlySet<string> {
  const declared = new Set<string>();
  const eventsExpr = getPropertyValue(defObj, "events");
  if (!eventsExpr) {
    return declared;
  }

  if (ts.isObjectLiteralExpression(eventsExpr)) {
    let hasSpread = false;
    for (const prop of eventsExpr.properties) {
      if (ts.isSpreadAssignment(prop)) {
        hasSpread = true;
        break;
      }
      if (ts.isPropertyAssignment(prop) || ts.isMethodDeclaration(prop)) {
        const name = getPropertyNameText(prop.name);
        if (name !== undefined) declared.add(name);
      } else if (ts.isShorthandPropertyAssignment(prop)) {
        declared.add(prop.name.text);
      }
    }
    if (!hasSpread) {
      return declared;
    }
  }

  const eventsType = typeChecker.getTypeAtLocation(eventsExpr);
  for (const sym of eventsType.getProperties()) {
    declared.add(sym.getName());
  }
  return declared;
}

function describeUndeclaredEvent(
  eventName: string,
  declaredEvents: ReadonlySet<string>,
  problem: string,
  target: string,
): Pick<DiagnosticSpec, "message" | "fix"> {
  const suggestion = suggestName(eventName, declaredEvents);
  if (!suggestion) {
    return {
      message: `Event "${eventName}" ${problem}.`,
      fix: {
        kind: "hint",
        description: `Declare "${eventName}" in the events map with a payload schema, or null if it has none.`,
        replacement: `events: { ${eventName}: null }`,
        target,
      },
    };
  }
  return {
    message: `Event "${eventName}" ${problem}; did you mean "${suggestion}"?`,
    fix: {
      kind: "safe",
      description: `Change "${eventName}" to "${suggestion}".`,
      replacement: target.replace(eventName, suggestion),
      target,
    },
  };
}

function getViewObjectParamName(viewExpr: ts.Expression): string | undefined {
  if (
    ts.isArrowFunction(viewExpr) ||
    ts.isFunctionExpression(viewExpr)
  ) {
    const param0 = viewExpr.parameters[0];
    if (param0 && ts.isIdentifier(param0.name)) {
      return param0.name.text;
    }
  }
  return undefined;
}

function getViewMethodParamName(
  defObj: ts.ObjectLiteralExpression,
): { readonly body: ts.Node; readonly paramName: string | undefined } | undefined {
  for (const prop of defObj.properties) {
    if (ts.isPropertyAssignment(prop) && getPropertyNameText(prop.name) === "view") {
      return {
        body: prop.initializer,
        paramName: getViewObjectParamName(prop.initializer),
      };
    }
    if (ts.isMethodDeclaration(prop) && getPropertyNameText(prop.name) === "view") {
      const param0 = prop.parameters[0];
      return {
        body: prop,
        paramName: param0 && ts.isIdentifier(param0.name) ? param0.name.text : undefined,
      };
    }
  }
  return undefined;
}

export const undeclaredEventRule: DiagnosticRule = {
  id: "POLYPH411",
  visit(node, ctx) {
    if (!ts.isCallExpression(node)) return;
    if (!ts.isIdentifier(node.expression) || !MACHINE_BUILDERS.has(node.expression.text)) {
      return;
    }

    const builder = node.expression.text;
    const defArg = builder === "machine" ? node.arguments[0] : node.arguments[1];
    if (!defArg || !ts.isObjectLiteralExpression(defArg)) return;

    const declaredEvents = collectDeclaredEvents(defArg, ctx.typeChecker);

    const statesExpr = getPropertyValue(defArg, "states");
    if (statesExpr && ts.isObjectLiteralExpression(statesExpr)) {
      for (const stateProp of statesExpr.properties) {
        if (
          !ts.isPropertyAssignment(stateProp) ||
          !ts.isObjectLiteralExpression(stateProp.initializer)
        ) {
          continue;
        }
        const onExpr = getPropertyValue(stateProp.initializer, "on");
        if (!onExpr || !ts.isObjectLiteralExpression(onExpr)) continue;

        for (const onProp of onExpr.properties) {
          let eventName: string | undefined;
          let targetNode: ts.Node = onProp;
          if (ts.isPropertyAssignment(onProp) || ts.isMethodDeclaration(onProp)) {
            eventName = getPropertyNameText(onProp.name);
            targetNode = onProp.name;
          } else if (ts.isShorthandPropertyAssignment(onProp)) {
            eventName = onProp.name.text;
            targetNode = onProp.name;
          }

          if (eventName !== undefined && !declaredEvents.has(eventName)) {
            ctx.report(targetNode, {
              code: "POLYPH411",
              severity: "error",
              ...describeUndeclaredEvent(
                eventName,
                declaredEvents,
                `in "on" is not declared in "events"`,
                targetNode.getText(ctx.sourceFile),
              ),
              why: "Every event handled by a machine, store, or component must be declared in its events map with a payload schema or null.",
            });
          }
        }
      }
    }

    if (builder === "component") {
      const viewInfo = getViewMethodParamName(defArg);
      if (viewInfo) {
        const visitView = (current: ts.Node): void => {
          if (
            current !== node &&
            ts.isCallExpression(current) &&
            ts.isIdentifier(current.expression) &&
            MACHINE_BUILDERS.has(current.expression.text)
          ) {
            return;
          }

          if (ts.isCallExpression(current)) {
            const callee = current.expression;
            const isBareSend =
              ts.isIdentifier(callee) && callee.text === "send";
            const isVcSend =
              viewInfo.paramName !== undefined &&
              ts.isPropertyAccessExpression(callee) &&
              ts.isIdentifier(callee.expression) &&
              callee.expression.text === viewInfo.paramName &&
              callee.name.text === "send";

            if (isBareSend || isVcSend) {
              const firstArg = current.arguments[0];
              if (
                firstArg &&
                (ts.isStringLiteral(firstArg) ||
                  ts.isNoSubstitutionTemplateLiteral(firstArg)) &&
                !declaredEvents.has(firstArg.text)
              ) {
                ctx.report(firstArg, {
                  code: "POLYPH411",
                  severity: "error",
                  ...describeUndeclaredEvent(
                    firstArg.text,
                    declaredEvents,
                    `sent from view is not declared in "events"`,
                    firstArg.getText(ctx.sourceFile),
                  ),
                  why: "Every event sent from view must be declared in the component's events map.",
                });
              }
            }
          }

          ts.forEachChild(current, visitView);
        };

        visitView(viewInfo.body);
      }
    }
  },
};

export const machineRules: ReadonlyArray<DiagnosticRule> = [
  sideEffectOrApiOutsideInvokeRule,
  immutableCtxRule,
  invokeOnErrorRule,
  undeclaredEventRule,
];
