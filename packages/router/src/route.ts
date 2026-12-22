import {
  adaptStandardSchema,
  coerceStringRecord,
  type AnyStandardSchema,
} from "@polyph/schema";
import {
  ROUTE_DEF_BRAND,
  ROUTE_REF_BRAND,
  ROUTE_TABLE_META,
  type CompiledRouteNode,
  type MatchedRouteNode,
  type RouteChildren,
  type RouteConfig,
  type RouteDefinition,
  type RouteMatch,
  type RouteRef,
  type RouteTable,
  type RouteTableInput,
  type RouteTableMetadata,
} from "./types";

export function isRouteRef(value: unknown): value is RouteRef {
  return (
    typeof value === "object" &&
    value !== null &&
    ROUTE_REF_BRAND in value &&
    (value as Record<symbol, unknown>)[ROUTE_REF_BRAND] === true
  );
}

export function assertRouteRef(
  value: unknown,
  caller: string,
): asserts value is RouteRef {
  if (!isRouteRef(value)) {
    throw new Error(
      `POLYPH310: ${caller} requires a typed RouteRef from routes(). Raw URL strings are not allowed.`,
    );
  }
}

export function route<
  TComponent = any,
  TParams extends AnyStandardSchema | undefined = undefined,
  TSearch extends AnyStandardSchema | undefined = undefined,
  TChildren extends RouteChildren | undefined = undefined,
  TStores extends Record<string, any> = Record<string, any>,
>(
  path: string,
  config: RouteConfig<TComponent, TParams, TSearch, TChildren, TStores>,
): RouteDefinition<TComponent, TParams, TSearch, TChildren, TStores> {
  if (!path || typeof path !== "string") {
    throw new Error("route(path, config) requires a non-empty path string.");
  }
  return {
    [ROUTE_DEF_BRAND]: true,
    path,
    config,
  };
}

export function joinRoutePaths(parentPath: string, childPath: string): string {
  if (childPath === "*") {
    return "*";
  }
  const normalizedParent =
    parentPath === "/" ? "" : parentPath.replace(/\/+$/, "");
  const normalizedChild =
    childPath === "/" || childPath === ""
      ? ""
      : childPath.startsWith("/")
        ? childPath
        : `/${childPath}`;
  const joined = `${normalizedParent}${normalizedChild}`;
  return joined === "" ? "/" : joined;
}

function splitPathSegments(pathname: string): string[] {
  const clean = pathname.replace(/^\/+|\/+$/g, "");
  if (clean === "") return [];
  return clean.split("/");
}

function validateWithSchemas(
  schemas: ReadonlyArray<AnyStandardSchema>,
  rawParams: Record<string, unknown>,
  coerceStrings: boolean,
): { readonly success: true; readonly data: Record<string, unknown> } | { readonly success: false } {
  let merged: Record<string, unknown> = {};
  for (const schema of schemas) {
    const input = coerceStrings
      ? coerceStringRecord(schema, rawParams as Record<string, string>)
      : rawParams;
    const res = adaptStandardSchema(schema).safeParse(input);
    if (!res.success) {
      return { success: false };
    }
    if (typeof res.data === "object" && res.data !== null) {
      merged = { ...merged, ...(res.data as Record<string, unknown>) };
    }
  }
  return { success: true, data: merged };
}

function validateSearch(
  searchSchema: AnyStandardSchema | undefined,
  rawSearch: Record<string, unknown>,
  coerceStrings: boolean,
): { readonly success: true; readonly data: Record<string, unknown> } | { readonly success: false } {
  if (!searchSchema) {
    return { success: true, data: { ...rawSearch } };
  }
  const input = coerceStrings
    ? coerceStringRecord(searchSchema, rawSearch as Record<string, string>)
    : rawSearch;
  const res = adaptStandardSchema(searchSchema).safeParse(input);
  if (!res.success) {
    return { success: false };
  }
  return {
    success: true,
    data:
      typeof res.data === "object" && res.data !== null
        ? (res.data as Record<string, unknown>)
        : {},
  };
}

function buildPathname(
  pattern: string,
  params: Record<string, unknown>,
): string {
  if (pattern === "*") {
    return "/404";
  }
  const segments = splitPathSegments(pattern);
  if (segments.length === 0) {
    return "/";
  }
  const resolved = segments.map((seg) => {
    if (seg.startsWith(":")) {
      const key = seg.slice(1);
      const val = params[key];
      if (val === undefined || val === null) {
        throw new Error(`Missing required route param ":${key}" for pattern "${pattern}".`);
      }
      return encodeURIComponent(String(val));
    }
    return seg;
  });
  return `/${resolved.join("/")}`;
}

function buildSearchString(search: Record<string, unknown>): string {
  const sp = new URLSearchParams();
  for (const [key, val] of Object.entries(search)) {
    if (val === undefined || val === null) continue;
    sp.set(key, String(val));
  }
  const str = sp.toString();
  return str ? `?${str}` : "";
}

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
        childDef,
        node,
        nodes,
        byName,
      );
      children.push(childNode);
    }
  }

  return node;
}

function createRouteHelper(node: CompiledRouteNode): any {
  const fn = (input?: Record<string, unknown>): RouteRef => {
    const rawInput = input ?? {};
    const { search: rawSearchInput, ...rawParamsInput } = rawInput;

    const validatedParams =
      node.paramSchemas.length > 0
        ? node.paramSchemas.reduce<Record<string, unknown>>((acc, schema) => {
            const parsed = adaptStandardSchema(schema).parse(rawParamsInput);
            return typeof parsed === "object" && parsed !== null
              ? { ...acc, ...(parsed as Record<string, unknown>) }
              : acc;
          }, {})
        : {};

    const searchInputObj =
      typeof rawSearchInput === "object" && rawSearchInput !== null
        ? (rawSearchInput as Record<string, unknown>)
        : {};
    const validatedSearch = node.searchSchema
      ? (adaptStandardSchema(node.searchSchema).parse(searchInputObj) as Record<
          string,
          unknown
        >)
      : {};

    const pathname = buildPathname(node.fullPattern, validatedParams);
    const searchStr = buildSearchString(validatedSearch);
    const path = `${pathname}${searchStr}`;

    return Object.freeze({
      [ROUTE_REF_BRAND]: true,
      name: node.name,
      path,
      pathname,
      params: Object.freeze(validatedParams),
      search: Object.freeze(validatedSearch),
    });
  };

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

export function parseUrlParts(rawUrl: string): {
  readonly pathname: string;
  readonly rawSearch: Record<string, string>;
  readonly searchString: string;
} {
  const qIndex = rawUrl.indexOf("?");
  const rawPathname = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
  const searchString = qIndex === -1 ? "" : rawUrl.slice(qIndex);
  const pathname =
    rawPathname === ""
      ? "/"
      : rawPathname.startsWith("/")
        ? rawPathname
        : `/${rawPathname}`;

  const rawSearch: Record<string, string> = {};
  if (searchString.length > 1) {
    const sp = new URLSearchParams(searchString.slice(1));
    for (const [k, v] of sp.entries()) {
      rawSearch[k] = v;
    }
  }
  return { pathname, rawSearch, searchString };
}

function matchPattern(
  pattern: string,
  pathname: string,
): { readonly matched: true; readonly params: Record<string, string>; readonly score: number } | { readonly matched: false } {
  if (pattern === "*") {
    return { matched: false };
  }
  const patternSegs = splitPathSegments(pattern);
  const pathSegs = splitPathSegments(pathname);
  if (patternSegs.length !== pathSegs.length) {
    return { matched: false };
  }

  const params: Record<string, string> = {};
  let score = 0;

  for (let i = 0; i < patternSegs.length; i += 1) {
    const pSeg = patternSegs[i]!;
    const uSeg = pathSegs[i]!;
    if (pSeg.startsWith(":")) {
      const key = pSeg.slice(1);
      params[key] = decodeURIComponent(uSeg);
      score += 1;
    } else if (pSeg === uSeg) {
      score += 10;
    } else {
      return { matched: false };
    }
  }

  return { matched: true, params, score };
}

function collectAncestry(node: CompiledRouteNode): CompiledRouteNode[] {
  const chain: CompiledRouteNode[] = [];
  let current: CompiledRouteNode | null = node;
  while (current) {
    chain.unshift(current);
    current = current.parent;
  }
  return chain;
}

export function createNotFoundMatch(
  meta: RouteTableMetadata,
  rawUrl: string,
): RouteMatch {
  const { pathname, rawSearch } = parseUrlParts(rawUrl);
  const nfSearch = validateSearch(meta.notFound.searchSchema, rawSearch, true);
  const search = nfSearch.success ? nfSearch.data : {};
  const fullPath = `${pathname}${buildSearchString(search)}`;
  return {
    name: meta.notFound.name,
    path: fullPath,
    pathname,
    params: {},
    search,
    isNotFound: true,
    matched: [
      {
        name: meta.notFound.name,
        pattern: meta.notFound.fullPattern,
        component: meta.notFound.definition.config.component,
        params: {},
        search,
        guard: meta.notFound.definition.config.guard,
      },
    ],
  };
}

export function matchRouteUrl(
  meta: RouteTableMetadata,
  rawUrl: string,
): RouteMatch {
  const { pathname, rawSearch } = parseUrlParts(rawUrl);

  interface Candidate {
    readonly node: CompiledRouteNode;
    readonly params: Record<string, unknown>;
    readonly search: Record<string, unknown>;
    readonly score: number;
    readonly depth: number;
  }

  let best: Candidate | null = null;

  for (const node of meta.nodes) {
    if (node === meta.notFound || node.fullPattern === "*") continue;
    const patMatch = matchPattern(node.fullPattern, pathname);
    if (!patMatch.matched) continue;

    const paramResult = validateWithSchemas(
      node.paramSchemas,
      patMatch.params,
      true,
    );
    if (!paramResult.success) continue;

    const searchResult = validateSearch(node.searchSchema, rawSearch, true);
    if (!searchResult.success) continue;

    const ancestry = collectAncestry(node);
    const depth = ancestry.length;
    if (
      !best ||
      patMatch.score > best.score ||
      (patMatch.score === best.score && depth > best.depth)
    ) {
      best = {
        node,
        params: paramResult.data,
        search: searchResult.data,
        score: patMatch.score,
        depth,
      };
    }
  }

  if (!best) {
    return createNotFoundMatch(meta, rawUrl);
  }

  const ancestry = collectAncestry(best.node);
  const matchedNodes: MatchedRouteNode[] = ancestry.map((ancestor) => ({
    name: ancestor.name,
    pattern: ancestor.fullPattern,
    component: ancestor.definition.config.component,
    params: best.params,
    search: best.search,
    guard: ancestor.definition.config.guard,
  }));

  const fullPath = `${pathname}${buildSearchString(best.search)}`;

  return {
    name: best.node.name,
    path: fullPath,
    pathname,
    params: best.params,
    search: best.search,
    isNotFound: false,
    matched: matchedNodes,
  };
}
