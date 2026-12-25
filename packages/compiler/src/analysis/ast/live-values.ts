import * as ts from "typescript";
import { getMachineDefinition } from "./machine-definition";
import { isInsideViewCallback } from "./polyph-scopes";
import { getPropertyNode } from "./ts-ast";

export type ViewFunction =
  | ts.ArrowFunction
  | ts.FunctionExpression
  | ts.MethodDeclaration;

function isViewFunction(node: ts.Node): node is ViewFunction {
  return (
    ts.isArrowFunction(node) ||
    ts.isFunctionExpression(node) ||
    ts.isMethodDeclaration(node)
  );
}

/** The `view` function of a `component(...)` call. */
export function findComponentView(node: ts.Node): ViewFunction | undefined {
  if (
    !ts.isCallExpression(node) ||
    !ts.isIdentifier(node.expression) ||
    node.expression.text !== "component"
  ) {
    return undefined;
  }
  const definition = getMachineDefinition(node);
  const property = definition && getPropertyNode(definition, "view");
  if (!property) return undefined;
  const fn = ts.isPropertyAssignment(property) ? property.initializer : property;
  return isViewFunction(fn) ? fn : undefined;
}

/** Whether `fn` renders one row of an `<Each>` inside a view. */
export function isEachRow(fn: ts.Node): boolean {
  const element = fn.parent?.parent;
  return (
    ts.isJsxExpression(fn.parent) &&
    ts.isJsxElement(element) &&
    ts.isIdentifier(element.openingElement.tagName) &&
    element.openingElement.tagName.text === "Each" &&
    isInsideViewCallback(fn)
  );
}

/**
 * Whether evaluating `expression` reads a value that changes over time.
 * Functions run later, so they count only when passed to a call.
 */
export function readsLiveValue(
  expression: ts.Expression,
  typeChecker: ts.TypeChecker,
): boolean {
  if (ts.isFunctionLike(expression)) return false;
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (
      ts.isFunctionLike(node) &&
      !(ts.isCallExpression(node.parent) && node !== node.parent.expression)
    ) {
      return;
    }
    if (ts.isIdentifier(node) && isLiveIdentifier(node, typeChecker)) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(expression);
  return found;
}

function isLiveIdentifier(
  identifier: ts.Identifier,
  typeChecker: ts.TypeChecker,
): boolean {
  const symbol = ts.isShorthandPropertyAssignment(identifier.parent)
    ? typeChecker.getShorthandAssignmentValueSymbol(identifier.parent)
    : typeChecker.getSymbolAtLocation(identifier);
  let declaration: ts.Node | undefined = symbol?.valueDeclaration;
  while (declaration && ts.isBindingElement(declaration)) {
    declaration = declaration.parent.parent;
  }
  if (!declaration) return false;
  if (ts.isParameter(declaration)) {
    const fn = declaration.parent;
    if (!isViewFunction(fn) || fn.parameters[0] !== declaration) return false;
    return isEachRow(fn) || isComponentView(fn);
  }
  return (
    ts.isVariableDeclaration(declaration) &&
    declaration.initializer !== undefined &&
    declaration.pos < identifier.pos &&
    !contains(declaration, identifier) &&
    isInsideViewCallback(declaration) &&
    readsLiveValue(declaration.initializer, typeChecker)
  );
}

function isComponentView(fn: ViewFunction): boolean {
  let current: ts.Node | undefined = fn;
  while (current && !ts.isCallExpression(current)) current = current.parent;
  return current !== undefined && findComponentView(current) === fn;
}

function contains(outer: ts.Node, inner: ts.Node): boolean {
  return outer.pos <= inner.pos && inner.end <= outer.end;
}
