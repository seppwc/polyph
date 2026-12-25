import type { AnyStandardSchema } from "@polyph/schema";
import { RoutePattern } from "./route-pattern";
import { createRouteRef } from "./route-ref";
import {
  parseParamsWithSchemas,
  parseSearchWithSchema,
} from "./schema-validation";
import {
  ROUTE_TABLE_META,
  type CompiledRouteNode,
  type RouteDefinition,
  type RouteRef,
  type RouteTable,
  type RouteTableInput,
  type RouteTableMetadata,
} from "./types";
import { buildSearchString, joinRoutePaths } from "./url";

function compileRouteNode(
  name: string,
  def: RouteDefinition<any, any, any, any, any>,
  parent: CompiledRouteNode | null,
  nodes: CompiledRouteNode[],
  byName: Map<string, CompiledRouteNode>,
): CompiledRouteNode {
  const fullPattern = parent
    ? joinRoutePaths(parent.fullPattern, def.path)
    : def.path === "/" || def.path === "*"
      ? def.path
      : joinRoutePaths("/", def.path);

  const paramSchemas: AnyStandardSchema[] = parent
    ? [...parent.paramSchemas]
    : [];
  if (def.config.params) {
    paramSchemas.push(def.config.params);
  }

  const children: CompiledRouteNode[] = [];
  const node: CompiledRouteNode = {
    name,
    fullPattern,
    routePattern: new RoutePattern(fullPattern),
    definition: def,
    parent,
    children,
    paramSchemas,
    searchSchema: def.config.search,
  };

  nodes.push(node);
  byName.set(name, node);

  if (def.config.children) {
    for (const [childKey, childDef] of Object.entries(def.config.children)) {
      const childNode = compileRouteNode(
        `${name}.${childKey}`,
        childDef as RouteDefinition<any, any, any, any, any>,
        node,
        nodes,
        byName,
      );
      children.push(childNode);
    }
  }

  return node;
}

export function buildRouteRefForNode(
  node: CompiledRouteNode,
  input?: Record<string, unknown>,
): RouteRef {
  const rawInput = input ?? {};
  const { search: rawSearchInput, ...rawParamsInput } = rawInput;

  const validatedParams = parseParamsWithSchemas(
    node.paramSchemas,
    rawParamsInput,
  );
  const validatedSearch = parseSearchWithSchema(
    node.searchSchema,
    rawSearchInput,
  );

  const pathname = node.routePattern.format(validatedParams);
  const searchStr = buildSearchString(validatedSearch);
  const path = `${pathname}${searchStr}`;

  return createRouteRef({
    name: node.name,
    path,
    pathname,
    params: validatedParams,
    search: validatedSearch,
  });
}

function createRouteHelper(node: CompiledRouteNode): any {
  const fn: Record<string, any> = (input?: Record<string, unknown>): RouteRef =>
    buildRouteRefForNode(node, input);

  for (const childNode of node.children) {
    const childKey = childNode.name.slice(node.name.length + 1);
    fn[childKey] = createRouteHelper(childNode);
  }

  return fn;
}

export function routes<T extends RouteTableInput>(table: T): RouteTable<T> {
  if (!table || typeof table !== "object" || !table.notFound) {
    throw new Error(
      'POLYPH730: routes() definition is missing required "notFound" route.',
    );
  }

  const nodes: CompiledRouteNode[] = [];
  const byName = new Map<string, CompiledRouteNode>();
  let notFoundNode: CompiledRouteNode | undefined;

  const helpers: Record<string, any> = {};

  for (const [key, def] of Object.entries(table)) {
    const compiled = compileRouteNode(key, def, null, nodes, byName);
    if (key === "notFound") {
      notFoundNode = compiled;
    }
    helpers[key] = createRouteHelper(compiled);
  }

  if (!notFoundNode) {
    throw new Error(
      'POLYPH730: routes() definition is missing required "notFound" route.',
    );
  }

  const meta: RouteTableMetadata = {
    nodes,
    notFound: notFoundNode,
    byName,
  };

  Object.defineProperty(helpers, ROUTE_TABLE_META, {
    value: meta,
    enumerable: false,
    configurable: false,
  });

  return helpers as RouteTable<T>;
}

export function getRouteTableMetadata(
  table: RouteTable<any>,
): RouteTableMetadata {
  const meta = (table as Record<symbol, unknown>)[ROUTE_TABLE_META] as
    | RouteTableMetadata
    | undefined;
  if (!meta) {
    throw new Error("Invalid route table: expected object created by routes().");
  }
  return meta;
}
