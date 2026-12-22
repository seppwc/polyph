import type { MachineNav } from "@polyph/machine";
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

export function createMemoryHistory(initialPath = "/"): RouterHistory {
  const entries: string[] = [initialPath];
  let index = 0;
  const listeners = new Set<(path: string) => void>();

  return {
    get location() {
      return entries[index] ?? "/";
    },
    push(path: string) {
      if (index < entries.length - 1) {
        entries.splice(index + 1);
      }
      entries.push(path);
      index = entries.length - 1;
    },
    replace(path: string) {
      entries[index] = path;
    },
    back() {
      if (index > 0) {
        index -= 1;
        const next = entries[index] ?? "/";
        for (const listener of listeners) {
          listener(next);
        }
      }
    },
    listen(listener: (path: string) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

interface BrowserWindowLike {
  readonly location: { readonly pathname: string; readonly search: string };
  readonly history: {
    pushState(data: unknown, unused: string, url?: string | null): void;
    replaceState(data: unknown, unused: string, url?: string | null): void;
    back(): void;
  };
  addEventListener(type: "popstate", listener: () => void): void;
  removeEventListener(type: "popstate", listener: () => void): void;
}

function getBrowserWindow(): BrowserWindowLike | undefined {
  const g = globalThis as { window?: BrowserWindowLike };
  return g.window;
}

export function createBrowserHistory(): RouterHistory {
  const readLocation = (): string => {
    const win = getBrowserWindow();
    if (!win) return "/";
    return `${win.location.pathname}${win.location.search}`;
  };

  return {
    get location() {
      return readLocation();
    },
    push(path: string) {
      getBrowserWindow()?.history.pushState(null, "", path);
    },
    replace(path: string) {
      getBrowserWindow()?.history.replaceState(null, "", path);
    },
    back() {
      getBrowserWindow()?.history.back();
    },
    listen(listener: (path: string) => void) {
      const win = getBrowserWindow();
      if (!win) {
        return () => {};
      }
      const onPopState = (): void => {
        listener(readLocation());
      };
      win.addEventListener("popstate", onPopState);
      return () => {
        win.removeEventListener("popstate", onPopState);
      };
    },
  };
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

  const matchListeners = new Set<(match: RouteMatch) => void>();
  let destroyed = false;

  const initialResolution = resolveNavigation(
    meta,
    history.location,
    resolveStores(),
    true,
  );
  let currentMatch: RouteMatch =
    initialResolution.status === "ok"
      ? initialResolution.match
      : createNotFoundMatch(meta, history.location);

  if (currentMatch.path !== history.location && !currentMatch.isNotFound) {
    history.replace(currentMatch.path);
  }

  function commitMatch(
    nextMatch: RouteMatch,
    historyMode: "push" | "replace" | "none",
  ): RouteMatch {
    if (historyMode === "push") {
      history.push(nextMatch.path);
    } else if (historyMode === "replace") {
      history.replace(nextMatch.path);
    }

    currentMatch = nextMatch;
    routerStore.commit(nextMatch);

    for (const listener of matchListeners) {
      listener(currentMatch);
    }

    return currentMatch;
  }

  function navigateInternal(
    rawUrl: string,
    historyMode: "push" | "replace" | "none",
  ): RouteMatch {
    if (destroyed) return currentMatch;
    const resolution = resolveNavigation(
      meta,
      rawUrl,
      resolveStores(),
      false,
    );
    if (resolution.status === "blocked") {
      return currentMatch;
    }
    return commitMatch(resolution.match, historyMode);
  }

  const unlistenHistory = history.listen((nextPath) => {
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

  const routerStore = createRouterStore({
    initialMatch: currentMatch,
    maxTraceLength: options.maxTraceLength,
    clock: options.clock,
    onTrace: options.onTrace,
    onNavigate(to) {
      if (destroyed) return;
      assertRouteRef(to, "router.store.send('navigate', ...)");
      navigate(to);
    },
    onStop() {
      destroyed = true;
      unlistenHistory();
      matchListeners.clear();
    },
  });

  const nav: MachineNav = {
    go(routeRef: unknown) {
      assertRouteRef(routeRef, "nav.go()");
      navigate(routeRef);
    },
  };

  return {
    get current() {
      return currentMatch;
    },
    store: routerStore.instance,
    nav,
    snapshot: () => routerStore.instance.snapshot(),
    navigate,
    replace,
    back: () => history.back(),
    subscribe(listener) {
      matchListeners.add(listener);
      return () => {
        matchListeners.delete(listener);
      };
    },
    destroy() {
      routerStore.instance.stop();
    },
  };
}
