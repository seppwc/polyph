import * as ts from "typescript";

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
