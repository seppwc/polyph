import type { MachineNav } from "@polyph/machine";
import {
  createBrowserHistory,
  createMemoryHistory,
  getBrowserWindow,
} from "./history";
import { resolveNavigation } from "./navigation";
import {
  assertRouteRef,
  createNotFoundMatch,
  getRouteTableMetadata,
} from "./route";
import { createRouterStore } from "./store";
import type {
  NavigateOptions,
  RouteMatch,
  RouteRef,
  RouterHistory,
  RouterInstance,
  RouterOptions,
  RouteTable,
} from "./types";

export { createBrowserHistory, createMemoryHistory } from "./history";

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
