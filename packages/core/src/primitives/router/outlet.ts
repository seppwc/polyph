import {
  createMemo,
  mergeProps,
  untrack,
  useContext,
  type JSX,
} from "solid-js";
import type { MatchedRouteNode } from "@polyph/router";
import { OutletContext } from "./router-context";

export interface OutletProps {
  readonly fallback?: JSX.Element;
}

/**
 * Identifies the page a matched node shows: the route plus the params in its
 * own pattern. Params of nested routes and search do not change the page.
 */
function toPageKey(node: MatchedRouteNode | undefined): string | null {
  if (!node) return null;
  const ownParams = Object.keys(node.params)
    .filter((name) => node.pattern.split("/").includes(`:${name}`))
    .sort()
    .map((name) => [name, String(node.params[name])]);
  return JSON.stringify([node.name, ownParams]);
}

/**
 * Renders the next matched route. The route component stays mounted while its
 * page key is unchanged and receives new params and search through its props.
 */
export function Outlet(props: OutletProps): JSX.Element {
  const matchedChain = useContext(OutletContext);
  const pageKey = createMemo(() => toPageKey(matchedChain()[0]));

  const rendered = createMemo<JSX.Element>(() => {
    const mountedKey = pageKey();
    const initialChain = untrack(matchedChain);
    const RouteComponent = initialChain[0]?.component as
      | ((routeProps: Record<string, unknown>) => JSX.Element)
      | undefined;

    if (typeof RouteComponent !== "function") {
      return props.fallback ?? null;
    }

    // Keep the last chain for this page, so that a page being left never reads
    // the params of the page replacing it.
    const chain = createMemo<ReadonlyArray<MatchedRouteNode>>((previous) => {
      const next = matchedChain();
      return toPageKey(next[0]) === mountedKey ? next : previous;
    }, initialChain);
    const routeProps = mergeProps(() => {
      const { params, search } = chain()[0]!;
      return { ...params, params, search };
    });

    return OutletContext.Provider({
      value: () => chain().slice(1),
      get children() {
        return untrack(() => RouteComponent(routeProps));
      },
    });
  });

  return rendered as unknown as JSX.Element;
}
