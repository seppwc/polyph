import { createMemo, untrack, useContext, type JSX } from "solid-js";
import type { MatchedRouteNode } from "@polyph/router";
import { OutletContext } from "./router-context";

export interface OutletProps {
  readonly fallback?: JSX.Element;
}

export function Outlet(props: OutletProps): JSX.Element {
  const matchedChain = useContext(OutletContext);

  const rendered = createMemo<JSX.Element>(() => {
    const chain = matchedChain();
    const head: MatchedRouteNode | undefined = chain[0];
    if (!head) {
      return props.fallback ?? null;
    }

    const tail = chain.slice(1);
    const RouteComponent = head.component as (
      routeProps: Record<string, unknown>,
    ) => JSX.Element;

    if (typeof RouteComponent !== "function") {
      return props.fallback ?? null;
    }

    return OutletContext.Provider({
      value: () => tail,
      get children() {
        return untrack(() =>
          RouteComponent({
            ...head.params,
            params: head.params,
            search: head.search,
          }),
        );
      },
    });
  });

  return rendered as unknown as JSX.Element;
}
