import * as ts from "typescript";

export const MACHINE_BUILDERS = new Set(["component", "machine", "store"]);

export function getPropertyNameText(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) {
    return name.text;
  }
  return undefined;
}

export function hasObjectProperty(
  obj: ts.ObjectLiteralExpression,
  propName: string,
): boolean {
  return obj.properties.some((prop) => {
    if (ts.isSpreadAssignment(prop)) {
      return true;
    }
    if (ts.isPropertyAssignment(prop) || ts.isMethodDeclaration(prop)) {
      return getPropertyNameText(prop.name) === propName;
    }
    if (ts.isShorthandPropertyAssignment(prop)) {
      return prop.name.text === propName;
    }
    return false;
  });
}

export function getRootIdentifierName(
  expr: ts.Expression,
): string | undefined {
  let current: ts.Expression = expr;
  while (
    ts.isPropertyAccessExpression(current) ||
    ts.isElementAccessExpression(current)
  ) {
    current = current.expression;
  }
  return ts.isIdentifier(current) ? current.text : undefined;
}

export function isAssignmentOperator(kind: ts.SyntaxKind): boolean {
  return (
    kind >= ts.SyntaxKind.FirstAssignment &&
    kind <= ts.SyntaxKind.LastAssignment
  );
}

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

export function functionReturnsJsx(fn: ts.FunctionLikeDeclaration): boolean {
  if (!fn.body) return false;
  if (!ts.isBlock(fn.body)) {
    return (
      ts.isJsxElement(fn.body) ||
      ts.isJsxSelfClosingElement(fn.body) ||
      ts.isJsxFragment(fn.body) ||
      (ts.isParenthesizedExpression(fn.body) &&
        (ts.isJsxElement(fn.body.expression) ||
          ts.isJsxSelfClosingElement(fn.body.expression) ||
          ts.isJsxFragment(fn.body.expression)))
    );
  }
  let found = false;
  const visitReturn = (n: ts.Node): void => {
    if (found) return;
    if (ts.isFunctionLike(n) && n !== fn) return;
    if (ts.isReturnStatement(n) && n.expression) {
      const expr = ts.isParenthesizedExpression(n.expression)
        ? n.expression.expression
        : n.expression;
      if (
        ts.isJsxElement(expr) ||
        ts.isJsxSelfClosingElement(expr) ||
        ts.isJsxFragment(expr)
      ) {
        found = true;
        return;
      }
    }
    ts.forEachChild(n, visitReturn);
  };
  ts.forEachChild(fn.body, visitReturn);
  return found;
}

export function isWriteEndpointNode(
  expr: ts.Expression,
  typeChecker: ts.TypeChecker,
  isLocalWriteEndpoint: (name: string) => boolean,
): boolean {
  if (ts.isIdentifier(expr) && isLocalWriteEndpoint(expr.text)) {
    return true;
  }
  if (
    ts.isCallExpression(expr) &&
    ts.isPropertyAccessExpression(expr.expression) &&
    ts.isIdentifier(expr.expression.expression) &&
    expr.expression.expression.text === "defineApi" &&
    expr.expression.name.text === "write"
  ) {
    return true;
  }

  const type = typeChecker.getTypeAtLocation(expr);
  const kindProp = type.getProperty("kind");
  if (kindProp) {
    const kindType = typeChecker.getTypeOfSymbolAtLocation(kindProp, expr);
    if (kindType.isStringLiteral() && kindType.value === "write") {
      return true;
    }
  }
  const typeText = typeChecker.typeToString(type);
  return typeText.startsWith("WriteEndpoint<");
}

export function isReadEndpointNode(
  expr: ts.Expression,
  typeChecker: ts.TypeChecker,
  isLocalReadEndpoint: (name: string) => boolean,
): boolean {
  if (ts.isIdentifier(expr) && isLocalReadEndpoint(expr.text)) {
    return true;
  }
  if (
    ts.isCallExpression(expr) &&
    ts.isPropertyAccessExpression(expr.expression) &&
    ts.isIdentifier(expr.expression.expression) &&
    expr.expression.expression.text === "defineApi" &&
    expr.expression.name.text === "read"
  ) {
    return true;
  }

  const type = typeChecker.getTypeAtLocation(expr);
  const kindProp = type.getProperty("kind");
  if (kindProp) {
    const kindType = typeChecker.getTypeOfSymbolAtLocation(kindProp, expr);
    if (kindType.isStringLiteral() && kindType.value === "read") {
      return true;
    }
  }
  const typeText = typeChecker.typeToString(type);
  return typeText.startsWith("ReadEndpoint<");
}

export function isApiEndpointNode(
  expr: ts.Expression,
  typeChecker: ts.TypeChecker,
  isLocalReadEndpoint: (name: string) => boolean,
  isLocalWriteEndpoint: (name: string) => boolean,
): boolean {
  return (
    isReadEndpointNode(expr, typeChecker, isLocalReadEndpoint) ||
    isWriteEndpointNode(expr, typeChecker, isLocalWriteEndpoint)
  );
}

export function isUnresolvedType(
  expr: ts.Expression,
  typeChecker: ts.TypeChecker,
): boolean {
  const type = typeChecker.getTypeAtLocation(expr);
  return (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0;
}

export function isQueryResultExpression(
  expr: ts.Expression,
  typeChecker: ts.TypeChecker,
  isLocalQueryVar: (name: string) => boolean,
): boolean {
  if (ts.isCallExpression(expr) && ts.isIdentifier(expr.expression)) {
    if (expr.expression.text === "query") {
      return true;
    }
  }
  if (ts.isIdentifier(expr) && isLocalQueryVar(expr.text)) {
    return true;
  }
  const type = typeChecker.getTypeAtLocation(expr);
  const typeText = typeChecker.typeToString(type);
  if (typeText.startsWith("QueryResult<")) {
    return true;
  }
  const statusProp = type.getProperty("status");
  const matchProp = type.getProperty("match");
  return Boolean(statusProp && matchProp);
}
