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
    expr.expression.expression.text === "query" &&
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
    expr.expression.expression.text === "query" &&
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

export function isBoundWriteEndpointNode(
  expr: ts.Expression,
  typeChecker: ts.TypeChecker,
  isLocalWriteEndpoint: (name: string) => boolean,
): boolean {
  if (
    ts.isCallExpression(expr) &&
    ts.isPropertyAccessExpression(expr.expression) &&
    expr.expression.name.text === "from"
  ) {
    if (
      isWriteEndpointNode(
        expr.expression.expression,
        typeChecker,
        isLocalWriteEndpoint,
      )
    ) {
      return true;
    }
  }
  const type = typeChecker.getTypeAtLocation(expr);
  const kindProp = type.getProperty("kind");
  if (kindProp) {
    const kindType = typeChecker.getTypeOfSymbolAtLocation(kindProp, expr);
    if (kindType.isStringLiteral() && kindType.value === "bound-write") {
      return true;
    }
  }
  return false;
}

export function endpointRequiresArgs(
  expr: ts.Expression,
  typeChecker: ts.TypeChecker,
): boolean {
  const type = typeChecker.getTypeAtLocation(expr);
  const argsProp = type.getProperty("args");
  if (!argsProp) return false;
  const argsType = typeChecker.getTypeOfSymbolAtLocation(argsProp, expr);
  const nonUndefined = typeChecker.getNonNullableType(argsType);
  if (nonUndefined.flags & ts.TypeFlags.Never) {
    return false;
  }
  // If args?: undefined (omitted), argsType is undefined (or optional undefined)
  if (argsType.flags & ts.TypeFlags.Undefined) {
    return false;
  }
  if (argsType.isUnion()) {
    const nonUndefMembers = argsType.types.filter(
      (t) => !(t.flags & ts.TypeFlags.Undefined),
    );
    return nonUndefMembers.length > 0;
  }
  return true;
}

export function typeIncludesNull(type: ts.Type): boolean {
  if (type.flags & ts.TypeFlags.Null) {
    return true;
  }
  if (type.isUnion()) {
    return type.types.some((t) => (t.flags & ts.TypeFlags.Null) !== 0);
  }
  return false;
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
