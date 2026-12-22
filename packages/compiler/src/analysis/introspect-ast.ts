import * as ts from "typescript";
import { getPropertyNameText, getPropertyValue } from "./ast/ts-ast";

export interface StaticRouteMetadata {
  readonly name: string;
  readonly pattern: string;
  readonly hasGuard: boolean;
  readonly params?: string;
  readonly search?: string;
  readonly children?: ReadonlyArray<string>;
}

export interface StaticApiMetadata {
  readonly name: string;
  readonly kind: "read" | "write";
  readonly args?: string;
  readonly returns?: string;
  readonly hasOptimistic?: boolean;
  readonly file: string;
}

export interface StaticComponentMetadata {
  readonly name: string;
  readonly initial?: string;
  readonly states: ReadonlyArray<string>;
  readonly uses: ReadonlyArray<string>;
  readonly props: ReadonlyArray<string>;
  readonly file: string;
}

export interface StaticStoreMetadata {
  readonly name: string;
  readonly initial?: string;
  readonly states: ReadonlyArray<string>;
  readonly file: string;
}

export interface StaticFileMetadata {
  readonly routes: ReadonlyArray<StaticRouteMetadata>;
  readonly api: ReadonlyArray<StaticApiMetadata>;
  readonly components: ReadonlyArray<StaticComponentMetadata>;
  readonly stores: ReadonlyArray<StaticStoreMetadata>;
}

function joinPattern(parent: string, child: string): string {
  if (child === "*") return "*";
  if (!parent || parent === "/") {
    return child.startsWith("/") ? child : `/${child}`;
  }
  const base = parent.endsWith("/") ? parent.slice(0, -1) : parent;
  const sub = child.startsWith("/") ? child : `/${child}`;
  return sub === "/" ? base : `${base}${sub}`;
}

function collectObjectKeys(obj: ts.Expression | undefined): string[] {
  if (!obj || !ts.isObjectLiteralExpression(obj)) return [];
  const keys: string[] = [];
  for (const prop of obj.properties) {
    if (ts.isPropertyAssignment(prop) || ts.isMethodDeclaration(prop)) {
      const k = getPropertyNameText(prop.name);
      if (k) keys.push(k);
    } else if (ts.isShorthandPropertyAssignment(prop)) {
      keys.push(prop.name.text);
    }
  }
  return keys;
}

function extractRouteEntries(
  name: string,
  routeCall: ts.CallExpression,
  parentPattern: string,
  sf: ts.SourceFile,
  out: StaticRouteMetadata[],
): void {
  const pathArg = routeCall.arguments[0];
  const rawPath = pathArg && ts.isStringLiteral(pathArg) ? pathArg.text : "/";
  const pattern = parentPattern
    ? joinPattern(parentPattern, rawPath)
    : rawPath === "/" || rawPath === "*"
      ? rawPath
      : joinPattern("/", rawPath);

  const configArg = routeCall.arguments[1];
  let hasGuard = false;
  let params: string | undefined;
  let search: string | undefined;
  const childNames: string[] = [];

  if (configArg && ts.isObjectLiteralExpression(configArg)) {
    hasGuard = Boolean(getPropertyValue(configArg, "guard"));
    const paramsNode = getPropertyValue(configArg, "params");
    if (paramsNode) params = paramsNode.getText(sf);
    const searchNode = getPropertyValue(configArg, "search");
    if (searchNode) search = searchNode.getText(sf);

    const childrenNode = getPropertyValue(configArg, "children");
    if (childrenNode && ts.isObjectLiteralExpression(childrenNode)) {
      for (const prop of childrenNode.properties) {
        if (ts.isPropertyAssignment(prop)) {
          const childKey = getPropertyNameText(prop.name);
          if (!childKey) continue;
          const childFullName = `${name}.${childKey}`;
          childNames.push(childFullName);
          if (
            ts.isCallExpression(prop.initializer) &&
            ts.isIdentifier(prop.initializer.expression) &&
            prop.initializer.expression.text === "route"
          ) {
            extractRouteEntries(
              childFullName,
              prop.initializer,
              pattern,
              sf,
              out,
            );
          }
        }
      }
    }
  }

  out.push({
    name,
    pattern,
    hasGuard,
    ...(params ? { params } : {}),
    ...(search ? { search } : {}),
    ...(childNames.length > 0 ? { children: childNames } : {}),
  });
}

function findEnclosingVarName(node: ts.Node): string | undefined {
  let curr: ts.Node | undefined = node.parent;
  while (curr) {
    if (ts.isVariableDeclaration(curr) && ts.isIdentifier(curr.name)) {
      return curr.name.text;
    }
    if (ts.isPropertyAssignment(curr)) {
      return getPropertyNameText(curr.name);
    }
    curr = curr.parent;
  }
  return undefined;
}

export function extractStaticMetadata(
  code: string,
  fileName: string,
): StaticFileMetadata {
  const sf = ts.createSourceFile(
    fileName,
    code,
    ts.ScriptTarget.ES2022,
    true,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  const routes: StaticRouteMetadata[] = [];
  const api: StaticApiMetadata[] = [];
  const components: StaticComponentMetadata[] = [];
  const stores: StaticStoreMetadata[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const expr = node.expression;

      // routes({ ... })
      if (
        ts.isIdentifier(expr) &&
        expr.text === "routes" &&
        node.arguments[0] &&
        ts.isObjectLiteralExpression(node.arguments[0])
      ) {
        for (const prop of node.arguments[0].properties) {
          if (ts.isPropertyAssignment(prop)) {
            const routeName = getPropertyNameText(prop.name);
            if (
              routeName &&
              ts.isCallExpression(prop.initializer) &&
              ts.isIdentifier(prop.initializer.expression) &&
              prop.initializer.expression.text === "route"
            ) {
              extractRouteEntries(routeName, prop.initializer, "", sf, routes);
            }
          }
        }
      }

      // defineApi.read(...) / defineApi.write(...)
      if (
        ts.isPropertyAccessExpression(expr) &&
        ts.isIdentifier(expr.expression) &&
        expr.expression.text === "defineApi" &&
        (expr.name.text === "read" || expr.name.text === "write")
      ) {
        const kind = expr.name.text;
        const varName = findEnclosingVarName(node) ?? `anonymous_${kind}`;
        const configArg = node.arguments[0];
        let argsText: string | undefined;
        let returnsText: string | undefined;
        let hasOptimistic = false;
        if (configArg && ts.isObjectLiteralExpression(configArg)) {
          const argsNode = getPropertyValue(configArg, "args");
          const returnsNode = getPropertyValue(configArg, "returns");
          if (argsNode) argsText = argsNode.getText(sf);
          if (returnsNode) returnsText = returnsNode.getText(sf);
          hasOptimistic = Boolean(getPropertyValue(configArg, "optimistic"));
        }
        api.push({
          name: varName,
          kind,
          ...(argsText ? { args: argsText } : {}),
          ...(returnsText ? { returns: returnsText } : {}),
          ...(hasOptimistic ? { hasOptimistic } : {}),
          file: fileName,
        });
      }

      // component("Name", { ... })
      if (
        ts.isIdentifier(expr) &&
        expr.text === "component" &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        const compName = node.arguments[0].text;
        const configArg = node.arguments[1];
        let initial: string | undefined;
        let states: string[] = [];
        let uses: string[] = [];
        let props: string[] = [];
        if (configArg && ts.isObjectLiteralExpression(configArg)) {
          const initNode = getPropertyValue(configArg, "initial");
          if (initNode && ts.isStringLiteral(initNode)) {
            initial = initNode.text;
          }
          states = collectObjectKeys(getPropertyValue(configArg, "states"));
          uses = collectObjectKeys(getPropertyValue(configArg, "uses"));
          props = collectObjectKeys(getPropertyValue(configArg, "props"));
        }
        components.push({
          name: compName,
          ...(initial ? { initial } : {}),
          states,
          uses,
          props,
          file: fileName,
        });
      }

      // store("Name", { ... })
      if (
        ts.isIdentifier(expr) &&
        expr.text === "store" &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        const storeName = node.arguments[0].text;
        const configArg = node.arguments[1];
        let initial: string | undefined;
        let states: string[] = [];
        if (configArg && ts.isObjectLiteralExpression(configArg)) {
          const initNode = getPropertyValue(configArg, "initial");
          if (initNode && ts.isStringLiteral(initNode)) {
            initial = initNode.text;
          }
          states = collectObjectKeys(getPropertyValue(configArg, "states"));
        }
        stores.push({
          name: storeName,
          ...(initial ? { initial } : {}),
          states,
          file: fileName,
        });
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sf);
  return { routes, api, components, stores };
}
