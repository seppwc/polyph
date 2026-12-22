import * as ts from "typescript";
import { getPropertyNameText } from "./ast-predicates";

export interface CollectedRouteInfo {
  readonly name: string;
  readonly guardNode?: ts.Node;
  readonly requiredParams: ReadonlySet<string>;
  readonly allParams: ReadonlySet<string>;
}

export interface CollectedRouteTable {
  readonly tableVarName?: string;
  readonly routes: ReadonlyMap<string, CollectedRouteInfo>;
}

const routeTablesFileCache = new WeakMap<
  ts.SourceFile,
  ReadonlyArray<CollectedRouteTable>
>();

function getPropertyValue(
  obj: ts.ObjectLiteralExpression,
  propName: string,
): ts.Expression | undefined {
  for (const prop of obj.properties) {
    if (ts.isPropertyAssignment(prop) && getPropertyNameText(prop.name) === propName) {
      return prop.initializer;
    }
    if (ts.isMethodDeclaration(prop) && getPropertyNameText(prop.name) === propName) {
      return undefined;
    }
  }
  return undefined;
}

function getPropertyNode(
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

function isOptionalOrDefaultSchema(expr: ts.Expression): boolean {
  if (!ts.isCallExpression(expr)) return false;
  const callee = expr.expression;
  if (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === "t" &&
    (callee.name.text === "optional" || callee.name.text === "default")
  ) {
    return true;
  }
  return false;
}

function extractParamsFromRouteCall(
  routeCall: ts.CallExpression,
  inheritedRequired: ReadonlySet<string>,
  inheritedAll: ReadonlySet<string>,
): {
  requiredParams: Set<string>;
  allParams: Set<string>;
  configObj?: ts.ObjectLiteralExpression;
} {
  const requiredParams = new Set<string>(inheritedRequired);
  const allParams = new Set<string>(inheritedAll);

  const pathArg = routeCall.arguments[0];
  if (pathArg && ts.isStringLiteral(pathArg)) {
    const segs = pathArg.text.split("/");
    for (const seg of segs) {
      if (seg.startsWith(":") && seg.length > 1) {
        const paramName = seg.slice(1);
        allParams.add(paramName);
        requiredParams.add(paramName);
      }
    }
  }

  const configArg = routeCall.arguments[1];
  if (!configArg || !ts.isObjectLiteralExpression(configArg)) {
    return { requiredParams, allParams };
  }

  const paramsProp = getPropertyValue(configArg, "params");
  if (
    paramsProp &&
    ts.isCallExpression(paramsProp) &&
    ts.isPropertyAccessExpression(paramsProp.expression) &&
    ts.isIdentifier(paramsProp.expression.expression) &&
    paramsProp.expression.expression.text === "t" &&
    paramsProp.expression.name.text === "object" &&
    paramsProp.arguments[0] &&
    ts.isObjectLiteralExpression(paramsProp.arguments[0])
  ) {
    const shapeObj = paramsProp.arguments[0];
    for (const prop of shapeObj.properties) {
      if (ts.isPropertyAssignment(prop)) {
        const key = getPropertyNameText(prop.name);
        if (!key) continue;
        allParams.add(key);
        if (isOptionalOrDefaultSchema(prop.initializer)) {
          requiredParams.delete(key);
        } else {
          requiredParams.add(key);
        }
      }
    }
  }

  return { requiredParams, allParams, configObj: configArg };
}

function collectRoutesFromObject(
  obj: ts.ObjectLiteralExpression,
  prefix: string,
  inheritedRequired: ReadonlySet<string>,
  inheritedAll: ReadonlySet<string>,
  out: Map<string, CollectedRouteInfo>,
): void {
  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = getPropertyNameText(prop.name);
    if (!key) continue;
    const fullName = prefix ? `${prefix}.${key}` : key;
    const init = prop.initializer;
    if (
      !ts.isCallExpression(init) ||
      !ts.isIdentifier(init.expression) ||
      init.expression.text !== "route"
    ) {
      continue;
    }

    const { requiredParams, allParams, configObj } = extractParamsFromRouteCall(
      init,
      inheritedRequired,
      inheritedAll,
    );
    const guardNode = configObj ? getPropertyNode(configObj, "guard") : undefined;

    out.set(fullName, {
      name: fullName,
      guardNode,
      requiredParams,
      allParams,
    });

    if (configObj) {
      const childrenProp = getPropertyValue(configObj, "children");
      if (childrenProp && ts.isObjectLiteralExpression(childrenProp)) {
        collectRoutesFromObject(
          childrenProp,
          fullName,
          requiredParams,
          allParams,
          out,
        );
      }
    }
  }
}

export function collectRouteTableFromCall(
  node: ts.CallExpression,
): CollectedRouteTable | undefined {
  if (
    !ts.isIdentifier(node.expression) ||
    node.expression.text !== "routes" ||
    !node.arguments[0] ||
    !ts.isObjectLiteralExpression(node.arguments[0])
  ) {
    return undefined;
  }

  let tableVarName: string | undefined;
  if (ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
    tableVarName = node.parent.name.text;
  }

  const routeMap = new Map<string, CollectedRouteInfo>();
  collectRoutesFromObject(
    node.arguments[0],
    "",
    new Set(),
    new Set(),
    routeMap,
  );
  return { tableVarName, routes: routeMap };
}

export function getRouteTablesInFile(
  sourceFile: ts.SourceFile,
): ReadonlyArray<CollectedRouteTable> {
  const cached = routeTablesFileCache.get(sourceFile);
  if (cached) {
    return cached;
  }

  const tables: CollectedRouteTable[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const table = collectRouteTableFromCall(node);
      if (table) {
        tables.push(table);
      }
    }
    ts.forEachChild(node, visit);
  };

  ts.forEachChild(sourceFile, visit);
  routeTablesFileCache.set(sourceFile, tables);
  return tables;
}

export function findRedirectCycles(
  edges: ReadonlyMap<string, ReadonlySet<string>>,
): ReadonlyArray<ReadonlyArray<string>> {
  const state = new Map<string, "visiting" | "visited">();
  const reportedRoots = new Set<string>();
  const cycles: Array<ReadonlyArray<string>> = [];

  const dfs = (current: string, stack: string[]): void => {
    state.set(current, "visiting");
    const neighbors = edges.get(current);
    if (neighbors) {
      for (const next of neighbors) {
        const nextState = state.get(next);
        if (nextState === "visiting") {
          const cycleStart = stack.indexOf(next);
          const cycle = [...stack.slice(cycleStart), next];
          const rootKey = cycle[0]!;
          if (!reportedRoots.has(rootKey)) {
            reportedRoots.add(rootKey);
            cycles.push(cycle);
          }
        } else if (!nextState) {
          dfs(next, [...stack, next]);
        }
      }
    }
    state.set(current, "visited");
  };

  for (const nodeName of edges.keys()) {
    if (!state.has(nodeName)) {
      dfs(nodeName, [nodeName]);
    }
  }

  return cycles;
}
