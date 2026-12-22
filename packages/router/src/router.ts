import type { MachineNav, MachineSnapshot, TraceEvent } from "@polyph/machine";
import { createNotFoundMatch } from "./domain/route-matcher";
import { assertRouteRef } from "./domain/route-ref";
import { getRouteTableMetadata } from "./domain/route-table";
import type { RouteMatch, RouteRef, RouteTable } from "./domain/types";
import {
  createBrowserHistory,
  getBrowserWindow,
} from "./history/browser-history";
import type { RouterHistory } from "./history/history";
import { createMemoryHistory } from "./history/memory-history";
import { resolveNavigation } from "./navigation/resolve-navigation";
import {
  createRouterStore,
  type RouterStoreCtx,
  type RouterStoreInstance,
  type RouterStoreState,
} from "./store/router-store";

export interface RouterOptions {
  readonly initialPath?: string;
  readonly history?: RouterHistory;
  readonly stores?: Record<string, any> | (() => Readonly<Record<string, any>>);
  readonly maxTraceLength?: number;
  readonly clock?: () => number;
  readonly onTrace?: (event: TraceEvent<RouterStoreCtx, RouterStoreState>) => void;
}

export interface NavigateOptions {
  readonly replace?: boolean;
}

export interface RouterInstance {
  readonly current: RouteMatch;
  readonly store: RouterStoreInstance;
  readonly nav: MachineNav;
  readonly snapshot: () => MachineSnapshot<RouterStoreCtx, RouterStoreState>;
  navigate(to: RouteRef<any, any, any>, options?: NavigateOptions): RouteMatch;
  replace(to: RouteRef<any, any, any>): RouteMatch;
  back(): void;
  subscribe(listener: (match: RouteMatch) => void): () => void;
  destroy(): void;
}

export function createRouter<T extends RouteTable<any>>(
  routeTable: T,
  options: RouterOptions = {},
): RouterInstance {
  const meta = getRouteTableMetadata(routeTable);
  const history: RouterHistory =
    options.history ??
    (options.initialPath !== undefined || !getBrowserWindow()
      ? createMemoryHistory(options.initialPath ?? "/")
      : createBrowserHistory());

  const resolveStores = (): Readonly<Record<string, any>> =>
    typeof options.stores === "function"
      ? options.stores()
      : options.stores ?? {};

  const initialResolution = resolveNavigation(
    meta,
    history.location,
    resolveStores(),
    true,
  );
  const initialMatch: RouteMatch =
    initialResolution.status === "ok"
      ? initialResolution.match
      : createNotFoundMatch(meta, history.location);

  if (initialMatch.path !== history.location && !initialMatch.isNotFound) {
    history.replace(initialMatch.path);
  }

  let unlistenHistory: (() => void) | undefined;

  const routerStore = createRouterStore({
    initialMatch,
    maxTraceLength: options.maxTraceLength,
    clock: options.clock,
    onTrace: options.onTrace,
    onNavigate(to) {
      if (routerStore.stopped) return;
      assertRouteRef(to, "router.store.send('navigate', ...)");
      navigate(to);
    },
    onStop() {
      unlistenHistory?.();
    },
  });

  function commitMatch(
    nextMatch: RouteMatch,
    historyMode: "push" | "replace" | "none",
  ): RouteMatch {
    if (historyMode === "push") {
      history.push(nextMatch.path);
    } else if (historyMode === "replace") {
      history.replace(nextMatch.path);
    }

    routerStore.commit(nextMatch);
    return routerStore.current;
  }

  function navigateInternal(
    rawUrl: string,
    historyMode: "push" | "replace" | "none",
  ): RouteMatch {
    if (routerStore.stopped) return routerStore.current;
    const resolution = resolveNavigation(
      meta,
      rawUrl,
      resolveStores(),
      false,
    );
    if (resolution.status === "blocked") {
      return routerStore.current;
    }
    return commitMatch(resolution.match, historyMode);
  }

  unlistenHistory = history.listen((nextPath) => {
    navigateInternal(nextPath, "none");
  });

  const navigate = (
    to: RouteRef<any, any, any>,
    navOptions: NavigateOptions = {},
  ): RouteMatch => {
    assertRouteRef(to, "router.navigate()");
    return navigateInternal(
      to.path,
      navOptions.replace ? "replace" : "push",
    );
  };

  const replace = (to: RouteRef<any, any, any>): RouteMatch => {
    return navigate(to, { replace: true });
  };

  const nav: MachineNav = {
    go(routeRef: unknown) {
      assertRouteRef(routeRef, "nav.go()");
      navigate(routeRef);
    },
  };

  return {
    get current() {
      return routerStore.current;
    },
    store: routerStore.instance,
    nav,
    snapshot: () => routerStore.instance.snapshot(),
    navigate,
    replace,
    back: () => history.back(),
    subscribe: (listener) => routerStore.subscribeMatch(listener),
    destroy() {
      routerStore.instance.stop();
    },
  };
}
