import * as ts from "typescript";
import { getPropertyNameText, getRootIdentifier } from "./ts-ast";

export const MACHINE_BUILDERS = new Set(["component", "machine", "store"]);

export function isInsideQueryEndpointRun(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (
      (ts.isPropertyAssignment(current) || ts.isMethodDeclaration(current)) &&
      getPropertyNameText(current.name) === "run"
    ) {
      const obj = current.parent;
      if (ts.isObjectLiteralExpression(obj) && ts.isCallExpression(obj.parent)) {
        const callee = obj.parent.expression;
        if (
          ts.isPropertyAccessExpression(callee) &&
          ts.isIdentifier(callee.expression) &&
          callee.expression.text === "query" &&
          (callee.name.text === "read" || callee.name.text === "write")
        ) {
          return true;
        }
      }
    }
    current = current.parent;
  }
  return false;
}

export function isInsideMachineDefinition(node: ts.Node): boolean {
  return getNearestEnclosingMachineBuilder(node) !== undefined;
}

export function getNearestEnclosingMachineBuilder(
  node: ts.Node,
): string | undefined {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (ts.isCallExpression(current)) {
      const callee = current.expression;
      if (ts.isIdentifier(callee) && MACHINE_BUILDERS.has(callee.text)) {
        return callee.text;
      }
    }
    current = current.parent;
  }
  return undefined;
}

export function isInsideViewCallback(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (
      (ts.isPropertyAssignment(current) || ts.isMethodDeclaration(current)) &&
      getPropertyNameText(current.name) === "view"
    ) {
      return isInsideMachineDefinition(current);
    }
    current = current.parent;
  }
  return false;
}

export function isInsideViewBodyWithoutHandler(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (ts.isJsxExpression(current)) {
      return true;
    }
    if (ts.isFunctionLike(current)) {
      const parent = current.parent;
      if (
        (ts.isPropertyAssignment(parent) || ts.isMethodDeclaration(parent)) &&
        getPropertyNameText(parent.name) === "view" &&
        isInsideMachineDefinition(parent)
      ) {
        return true;
      }
      return false;
    }
    current = current.parent;
  }
  return false;
}

export function isInsideInvokeRun(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (
      (ts.isPropertyAssignment(current) || ts.isMethodDeclaration(current)) &&
      getPropertyNameText(current.name) === "run"
    ) {
      const invokeObj = current.parent;
      if (
        ts.isObjectLiteralExpression(invokeObj) &&
        ts.isPropertyAssignment(invokeObj.parent) &&
        getPropertyNameText(invokeObj.parent.name) === "invoke" &&
        isInsideMachineDefinition(invokeObj.parent)
      ) {
        return true;
      }
    }
    current = current.parent;
  }
  return false;
}

export function isInsideEnterOrInvokeCallback(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (ts.isPropertyAssignment(current) || ts.isMethodDeclaration(current)) {
      const propName = getPropertyNameText(current.name);
      if (propName === "enter" && isInsideMachineDefinition(current)) {
        return true;
      }
      if (
        (propName === "run" || propName === "onDone" || propName === "onError") &&
        ts.isObjectLiteralExpression(current.parent) &&
        ts.isPropertyAssignment(current.parent.parent) &&
        getPropertyNameText(current.parent.parent.name) === "invoke" &&
        isInsideMachineDefinition(current.parent.parent)
      ) {
        return true;
      }
    }
    current = current.parent;
  }
  return false;
}

export function getEnclosingMachineBuilderName(
  obj: ts.ObjectLiteralExpression,
): string | undefined {
  const parent = obj.parent;
  if (ts.isCallExpression(parent) && ts.isIdentifier(parent.expression)) {
    const name = parent.expression.text;
    if (MACHINE_BUILDERS.has(name)) {
      return name;
    }
  }
  return undefined;
}

function isFromCall(call: ts.CallExpression): boolean {
  return (
    ts.isPropertyAccessExpression(call.expression) &&
    call.expression.name.text === "from"
  );
}

/** Whether `fn` belongs to a machine definition itself, not to code inside one of its callbacks. */
function isMachineCallback(fn: ts.Node): boolean {
  let current: ts.Node | undefined = fn.parent;
  while (current && !ts.isFunctionLike(current)) {
    if (ts.isCallExpression(current) && !isFromCall(current)) {
      const { expression } = current;
      return ts.isIdentifier(expression) && MACHINE_BUILDERS.has(expression.text);
    }
    current = current.parent;
  }
  return false;
}

/**
 * Whether an identifier refers to a value the machine passed to a callback.
 * Unrelated variables, such as a canvas context named `ctx`, do not.
 */
export function isMachineValueReference(
  identifier: ts.Identifier,
  typeChecker: ts.TypeChecker,
): boolean {
  let declaration: ts.Node | undefined =
    typeChecker.getSymbolAtLocation(identifier)?.valueDeclaration;
  while (
    declaration &&
    (ts.isBindingElement(declaration) || ts.isObjectBindingPattern(declaration))
  ) {
    declaration = declaration.parent;
  }
  if (!declaration) return false;
  if (ts.isParameter(declaration)) {
    return isMachineCallback(declaration.parent);
  }
  if (
    !ts.isVariableDeclaration(declaration) ||
    !ts.isObjectBindingPattern(declaration.name) ||
    !declaration.initializer
  ) {
    return false;
  }
  const source = getRootIdentifier(declaration.initializer);
  return source !== undefined && isMachineValueReference(source, typeChecker);
}
