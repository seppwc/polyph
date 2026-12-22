import { createContext, useContext, type Accessor } from "solid-js";
import type {
  MatchedRouteNode,
  RouteMatch,
  RouterInstance,
} from "@polyph/router";

export interface RouterContextValue {
  readonly router: RouterInstance;
  readonly match: Accessor<RouteMatch>;
}

export const RouterContext = createContext<RouterContextValue | undefined>(
  undefined,
);

export const OutletContext = createContext<
  Accessor<ReadonlyArray<MatchedRouteNode>>
>(() => []);

export function useRouter(): RouterInstance {
  const ctx = useContext(RouterContext);
  if (!ctx) {
    throw new Error("useRouter() must be called inside <Router router={...} />.");
  }
  return ctx.router;
}

export function useRoute(): RouteMatch {
  const ctx = useContext(RouterContext);
  if (!ctx) {
    throw new Error("useRoute() must be called inside <Router router={...} />.");
  }
  return {
    get name() {
      return ctx.match().name;
    },
    get path() {
      return ctx.match().path;
    },
    get pathname() {
      return ctx.match().pathname;
    },
    get params() {
      return ctx.match().params;
    },
    get search() {
      return ctx.match().search;
    },
    get isNotFound() {
      return ctx.match().isNotFound;
    },
    get matched() {
      return ctx.match().matched;
    },
  };
}
