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

/**
 * How a navigation updates the history. `"traversed"` means the history already
 * moved (Back or Forward), so its entry only changes if a guard overrides it.
 */
type HistoryMode = "push" | "replace" | "traversed";

export interface NavigateOptions {
  readonly replace?: boolean;
}

export type NavTraceEvent =
  | {
      readonly type: "nav:navigate";
      readonly from: string;
      readonly to: string;
      readonly name: string;
      readonly timestamp: number;
    }
  | {
      readonly type: "nav:redirect";
      readonly from: string;
      readonly to: string;
      readonly name: string;
      readonly timestamp: number;
    }
  | {
      readonly type: "nav:blocked";
      readonly from: string;
      readonly to: string;
      readonly reason: "guard";
      readonly timestamp: number;
    };

export interface RouteIntrospectionEntry {
  readonly name: string;
  readonly pattern: string;
  readonly hasGuard: boolean;
  readonly params?: ReadonlyArray<unknown>;
  readonly search?: unknown;
  readonly children?: ReadonlyArray<string>;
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
  navTrace?(): ReadonlyArray<NavTraceEvent>;
  replayPath?(path: string): RouteMatch;
  getRouteTable?(): ReadonlyArray<RouteIntrospectionEntry>;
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

  const clock = options.clock ?? Date.now;
  const maxNavLogLength = options.maxTraceLength ?? 500;
  const navLog: NavTraceEvent[] = [];

  function recordNav(event: NavTraceEvent): void {
    navLog.push(event);
    if (navLog.length > maxNavLogLength) {
      navLog.shift();
    }
  }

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

  if (initialResolution.status === "ok" && initialResolution.redirected) {
    recordNav({
      type: "nav:redirect",
      from: history.location,
      to: initialMatch.path,
      name: initialMatch.name,
      timestamp: clock(),
    });
  }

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
    historyMode: HistoryMode,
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
    historyMode: HistoryMode,
  ): RouteMatch {
    if (routerStore.stopped) return routerStore.current;
    const fromPath = routerStore.current.path;
    const resolution = resolveNavigation(
      meta,
      rawUrl,
      resolveStores(),
      false,
    );
    if (resolution.status === "blocked") {
      recordNav({
        type: "nav:blocked",
        from: fromPath,
        to: rawUrl,
        reason: "guard",
        timestamp: clock(),
      });
      if (historyMode === "traversed") {
        history.replace(fromPath);
      }
      return routerStore.current;
    }
    if (resolution.redirected) {
      recordNav({
        type: "nav:redirect",
        from: rawUrl,
        to: resolution.match.path,
        name: resolution.match.name,
        timestamp: clock(),
      });
    }
    recordNav({
      type: "nav:navigate",
      from: fromPath,
      to: resolution.match.path,
      name: resolution.match.name,
      timestamp: clock(),
    });
    const overridesTraversal =
      historyMode === "traversed" && resolution.redirected;
    return commitMatch(
      resolution.match,
      overridesTraversal ? "replace" : historyMode,
    );
  }

  unlistenHistory = history.listen((nextPath) => {
    navigateInternal(nextPath, "traversed");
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
    navTrace: () => navLog.slice(),
    replayPath: (path: string) => navigateInternal(path, "push"),
    getRouteTable: () =>
      meta.nodes.map((node) => {
        const serializeSchema = (schema: any): unknown => {
          if (schema && typeof schema === "object" && "ast" in schema) {
            return schema.ast;
          }
          return { vendor: schema?.["~standard"]?.vendor ?? "unknown" };
        };
        return {
          name: node.name,
          pattern: node.fullPattern,
          hasGuard: Boolean(node.definition.config.guard),
          ...(node.paramSchemas.length > 0
            ? { params: node.paramSchemas.map(serializeSchema) }
            : {}),
          ...(node.searchSchema
            ? { search: serializeSchema(node.searchSchema) }
            : {}),
          ...(node.children.length > 0
            ? { children: node.children.map((c) => c.name) }
            : {}),
        };
      }),
    destroy() {
      routerStore.instance.stop();
    },
  };
}
