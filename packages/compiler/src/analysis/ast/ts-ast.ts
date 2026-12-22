import * as ts from "typescript";

export function getPropertyNameText(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) {
    return name.text;
  }
  return undefined;
}

export function getPropertyValue(
  obj: ts.ObjectLiteralExpression,
  propName: string,
): ts.Expression | undefined {
  for (const prop of obj.properties) {
    if (
      ts.isPropertyAssignment(prop) &&
      getPropertyNameText(prop.name) === propName
    ) {
      return prop.initializer;
    }
    if (
      ts.isMethodDeclaration(prop) &&
      getPropertyNameText(prop.name) === propName
    ) {
      return undefined;
    }
  }
  return undefined;
}

export function getPropertyNode(
  obj: ts.ObjectLiteralExpression,
  propName: string,
): ts.ObjectLiteralElementLike | undefined {
  return obj.properties.find((prop) => {
    if (ts.isPropertyAssignment(prop) || ts.isMethodDeclaration(prop)) {
      return getPropertyNameText(prop.name) === propName;
    }
    if (ts.isShorthandPropertyAssignment(prop)) {
      return prop.name.text === propName;
    }
    return false;
  });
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

export function getPropertyChain(expr: ts.Expression): string[] | undefined {
  const parts: string[] = [];
  let current: ts.Expression = expr;
  while (ts.isPropertyAccessExpression(current)) {
    parts.unshift(current.name.text);
    current = current.expression;
  }
  if (!ts.isIdentifier(current)) {
    return undefined;
  }
  parts.unshift(current.text);
  return parts;
}

export function isStringLikeExpression(
  expr: ts.Expression,
  typeChecker: ts.TypeChecker,
): boolean {
  if (
    ts.isStringLiteral(expr) ||
    ts.isNoSubstitutionTemplateLiteral(expr) ||
    ts.isTemplateExpression(expr)
  ) {
    return true;
  }
  const type = typeChecker.getTypeAtLocation(expr);
  return (type.flags & (ts.TypeFlags.String | ts.TypeFlags.StringLiteral)) !== 0;
}

export function isAssignmentOperator(kind: ts.SyntaxKind): boolean {
  return (
    kind >= ts.SyntaxKind.FirstAssignment &&
    kind <= ts.SyntaxKind.LastAssignment
  );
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
