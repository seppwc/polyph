import { validateSearch, validateWithSchemas } from "./schema-validation";
import type {
  CompiledRouteNode,
  MatchedRouteNode,
  RouteMatch,
  RouteTableMetadata,
} from "./types";
import { buildSearchString, parseUrlParts } from "./url";

function collectAncestry(node: CompiledRouteNode): CompiledRouteNode[] {
  const chain: CompiledRouteNode[] = [];
  let current: CompiledRouteNode | null = node;
  while (current) {
    chain.unshift(current);
    current = current.parent;
  }
  return chain;
}

/** The title of the last node in `ancestry` that has one, as match fields. */
function resolveTitle(
  ancestry: ReadonlyArray<CompiledRouteNode>,
  params: Record<string, unknown>,
  search: Record<string, unknown>,
): Pick<RouteMatch, "title"> {
  for (const node of [...ancestry].reverse()) {
    const { title } = node.definition.config;
    if (title === undefined) continue;
    return {
      title: typeof title === "function" ? title({ params, search }) : title,
    };
  }
  return {};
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
    ...resolveTitle([meta.notFound], {}, search),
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
    const patMatch = node.routePattern.match(pathname);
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
    ...resolveTitle(ancestry, best.params, best.search),
    matched: matchedNodes,
  };
}
