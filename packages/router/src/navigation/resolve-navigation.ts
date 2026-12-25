import { createNotFoundMatch, matchRouteUrl } from "../domain/route-matcher";
import { createRouteRef, isRouteRef } from "../domain/route-ref";
import { buildRouteRefForNode } from "../domain/route-table";
import type {
  RouteGuardRedirect,
  RouteMatch,
  RouteRef,
  RouteTableMetadata,
} from "../domain/types";

export const MAX_GUARD_REDIRECTS = 10;

export type NavigationResolution =
  | { readonly status: "ok"; readonly match: RouteMatch; readonly redirected?: boolean }
  | { readonly status: "blocked" };

export function resolveNavigation(
  meta: RouteTableMetadata,
  rawUrl: string,
  stores: Readonly<Record<string, any>>,
  isInitial: boolean,
): NavigationResolution {
  let targetUrl = rawUrl;
  let redirected = false;
  const visited = new Set<string>();

  const redirect: RouteGuardRedirect = (routeName, input) => {
    const targetNode = meta.byName.get(routeName);
    if (!targetNode) {
      throw new Error(
        `POLYPH310: Unknown route "${routeName}" in guard redirect().`,
      );
    }
    return buildRouteRefForNode(targetNode, input);
  };

  for (let step = 0; step <= MAX_GUARD_REDIRECTS; step += 1) {
    const candidate = matchRouteUrl(meta, targetUrl);
    const visitKey = `${candidate.name}:${candidate.path}`;

    if (visited.has(visitKey)) {
      throw new Error(
        `POLYPH720: Route guard redirect loop detected (${[...visited, visitKey].join(" -> ")}).`,
      );
    }
    visited.add(visitKey);

    let redirectedTo: RouteRef<any, any, any> | null = null;
    let blocked = false;

    for (const node of candidate.matched) {
      if (!node.guard) continue;
      const toRef = createRouteRef({
        name: candidate.name,
        path: candidate.path,
        pathname: candidate.pathname,
        params: candidate.params,
        search: candidate.search,
      });
      const guardResult = node.guard({
        params: candidate.params,
        search: candidate.search,
        stores,
        to: toRef,
        redirect,
      });
      if (typeof (guardResult as { then?: unknown } | undefined)?.then === "function") {
        throw new Error(
          `Guard for route "${node.name}" returned a Promise. Guards must return true, false, or a RouteRef synchronously.`,
        );
      }
      if (guardResult === false) {
        blocked = true;
        break;
      }
      if (isRouteRef(guardResult)) {
        redirectedTo = guardResult;
        break;
      }
    }

    if (blocked) {
      if (isInitial) {
        return {
          status: "ok",
          match: createNotFoundMatch(meta, targetUrl),
        };
      }
      return { status: "blocked" };
    }

    if (redirectedTo) {
      redirected = true;
      targetUrl = redirectedTo.path;
      continue;
    }

    return { status: "ok", match: candidate, ...(redirected ? { redirected: true } : {}) };
  }

  throw new Error(
    `POLYPH720: Route guard redirect loop detected (exceeded ${MAX_GUARD_REDIRECTS} redirects).`,
  );
}
