import { joinRoutePaths } from "@polyph/router";
import * as ts from "typescript";
import {
  readEndpointName,
  readMachineGraph,
  type TransitionNode,
} from "./ast/machine-definition";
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

export interface StaticEventMetadata {
  readonly name: string;
  /** Source of the payload schema. */
  readonly payload?: string;
}

export interface StaticTransitionMetadata extends TransitionNode {
  readonly from: string;
}

export interface StaticComponentMetadata {
  readonly name: string;
  readonly initial?: string;
  readonly states: ReadonlyArray<string>;
  readonly stores: ReadonlyArray<string>;
  readonly props: ReadonlyArray<string>;
  readonly events: ReadonlyArray<StaticEventMetadata>;
  readonly transitions: ReadonlyArray<StaticTransitionMetadata>;
  /** Endpoint each state runs through `invoke`. */
  readonly invokes: Readonly<Record<string, string>>;
  /** Endpoint of each entry in `queries`. */
  readonly queries: Readonly<Record<string, string>>;
  /** Endpoint each entry in `tasks` runs. */
  readonly tasks: Readonly<Record<string, string>>;
  /** Source of each schema in `props`. */
  readonly propSchemas: Readonly<Record<string, string>>;
  /** Event that `form` submits. */
  readonly form?: string;
  readonly file: string;
}

export interface StaticStoreMetadata {
  readonly name: string;
  readonly initial?: string;
  readonly states: ReadonlyArray<string>;
  readonly file: string;
}

export interface StaticSchemaMetadata {
  readonly name: string;
  readonly source: string;
}

export interface StaticFileMetadata {
  /** Exported consts built with `t`, such as `export const Todo = t.object(...)`. */
  readonly schemas: ReadonlyArray<StaticSchemaMetadata>;
  readonly routes: ReadonlyArray<StaticRouteMetadata>;
  readonly api: ReadonlyArray<StaticApiMetadata>;
  readonly components: ReadonlyArray<StaticComponentMetadata>;
  readonly stores: ReadonlyArray<StaticStoreMetadata>;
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

function readBehavior(
  definition: ts.Expression | undefined,
  sf: ts.SourceFile,
): Pick<
  StaticComponentMetadata,
  | "events"
  | "transitions"
  | "invokes"
  | "queries"
  | "tasks"
  | "propSchemas"
  | "form"
> {
  if (!definition || !ts.isObjectLiteralExpression(definition)) {
    return {
      events: [],
      transitions: [],
      invokes: {},
      queries: {},
      tasks: {},
      propSchemas: {},
    };
  }
  const states = readMachineGraph(definition)?.states ?? [];
  const form = getPropertyValue(definition, "form");
  const submit =
    form && ts.isObjectLiteralExpression(form)
      ? getPropertyValue(form, "submit")
      : undefined;
  return {
    events: readEntries(definition, "events").map(([name, schema]) => ({
      name,
      ...(schema && schema.kind !== ts.SyntaxKind.NullKeyword
        ? { payload: schema.getText(sf) }
        : {}),
    })),
    transitions: states.flatMap(({ name, transitions }) =>
      transitions.map((transition) => ({ from: name, ...transition })),
    ),
    invokes: Object.fromEntries(
      states.flatMap(({ name, invokes }) => (invokes ? [[name, invokes]] : [])),
    ),
    queries: readEndpoints(readEntries(definition, "queries")),
    tasks: readEndpoints(
      readEntries(definition, "tasks").map(([name, task]) => [
        name,
        task && ts.isObjectLiteralExpression(task)
          ? getPropertyValue(task, "run")
          : undefined,
      ]),
    ),
    propSchemas: Object.fromEntries(
      readEntries(definition, "props").map(([name, schema]) => [
        name,
        schema?.getText(sf) ?? name,
      ]),
    ),
    ...(submit && ts.isStringLiteralLike(submit) ? { form: submit.text } : {}),
  };
}

function readExportedSchemas(
  statement: ts.Statement,
  sf: ts.SourceFile,
): StaticSchemaMetadata[] {
  if (
    !ts.isVariableStatement(statement) ||
    !statement.modifiers?.some(
      ({ kind }) => kind === ts.SyntaxKind.ExportKeyword,
    )
  ) {
    return [];
  }
  return statement.declarationList.declarations.flatMap(
    ({ name, initializer }) =>
      ts.isIdentifier(name) && initializer && isSchemaExpression(initializer)
        ? [{ name: name.text, source: initializer.getText(sf) }]
        : [],
  );
}

function isSchemaExpression(expression: ts.Expression): boolean {
  return (
    ts.isCallExpression(expression) &&
    ts.isPropertyAccessExpression(expression.expression) &&
    ts.isIdentifier(expression.expression.expression) &&
    expression.expression.expression.text === "t"
  );
}

type ObjectEntry = readonly [string, ts.Expression | undefined];

function readEntries(
  definition: ts.ObjectLiteralExpression,
  field: string,
): ObjectEntry[] {
  const value = getPropertyValue(definition, field);
  if (!value || !ts.isObjectLiteralExpression(value)) return [];
  return value.properties.flatMap((property): ObjectEntry[] => {
    const name = property.name && getPropertyNameText(property.name);
    if (!name) return [];
    if (ts.isShorthandPropertyAssignment(property)) {
      return [[name, property.name]];
    }
    return [
      [
        name,
        ts.isPropertyAssignment(property) ? property.initializer : undefined,
      ],
    ];
  });
}

function readEndpoints(
  entries: ReadonlyArray<ObjectEntry>,
): Record<string, string> {
  return Object.fromEntries(
    entries.flatMap(([name, expression]) => {
      const endpoint = expression && readEndpointName(expression);
      return endpoint ? [[name, endpoint]] : [];
    }),
  );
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
  const pattern = joinRoutePaths(parentPattern, rawPath);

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
  const schemas = sf.statements.flatMap((statement) =>
    readExportedSchemas(statement, sf),
  );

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

      // query.read(...) / query.write(...)
      if (
        ts.isPropertyAccessExpression(expr) &&
        ts.isIdentifier(expr.expression) &&
        expr.expression.text === "query" &&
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
        let stores: string[] = [];
        let props: string[] = [];
        if (configArg && ts.isObjectLiteralExpression(configArg)) {
          const initNode = getPropertyValue(configArg, "initial");
          if (initNode && ts.isStringLiteral(initNode)) {
            initial = initNode.text;
          }
          states = collectObjectKeys(getPropertyValue(configArg, "states"));
          stores = collectObjectKeys(getPropertyValue(configArg, "stores"));
          props = collectObjectKeys(getPropertyValue(configArg, "props"));
        }
        components.push({
          name: compName,
          ...(initial ? { initial } : {}),
          states,
          stores,
          props,
          ...readBehavior(configArg, sf),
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
  return { schemas, routes, api, components, stores };
}
