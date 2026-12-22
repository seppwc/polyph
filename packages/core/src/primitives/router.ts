import {
  createContext,
  createSignal,
  onCleanup,
  useContext,
  type Accessor,
  type JSX,
} from "solid-js";
import type {
  MatchedRouteNode,
  RouteMatch,
  RouterInstance,
} from "@polyph/router";
import { MountRegistryContext } from "../runtime/component";
import { scheduleUpdate } from "../runtime/scheduler";
import { Outlet } from "./outlet";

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

export interface RouterProps {
  readonly router: RouterInstance;
  readonly fallback?: JSX.Element;
}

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

export function Router(props: RouterProps): JSX.Element {
  const registry = useContext(MountRegistryContext);

  const unregisterRouter = registry?.registerRouter?.(props.router);
  const [match, setMatch] = createSignal<RouteMatch>(props.router.current);

  const unsub = props.router.subscribe((nextMatch) => {
    scheduleUpdate(() => {
      setMatch(() => nextMatch);
    });
  });

  onCleanup(() => {
    unsub();
    unregisterRouter?.();
  });

  return RouterContext.Provider({
    value: {
      router: props.router,
      match,
    },
    get children() {
      return OutletContext.Provider({
        value: () => match().matched,
        get children() {
          return Outlet({ fallback: props.fallback });
        },
      });
    },
  });
}
