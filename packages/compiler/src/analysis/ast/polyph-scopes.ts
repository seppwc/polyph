import * as ts from "typescript";
import { getPropertyNameText } from "./ts-ast";

export const MACHINE_BUILDERS = new Set(["component", "machine", "store"]);

export function isInsideDefineApiRun(node: ts.Node): boolean {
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
          callee.expression.text === "defineApi" &&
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

export function isInsideJsxExpressionWithoutFunction(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (ts.isFunctionLike(current)) {
      return false;
    }
    if (ts.isJsxExpression(current)) {
      return true;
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

export function isInsideInvokeSrc(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (
      (ts.isPropertyAssignment(current) || ts.isMethodDeclaration(current)) &&
      getPropertyNameText(current.name) === "src"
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
        (propName === "src" || propName === "onDone" || propName === "onError") &&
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
