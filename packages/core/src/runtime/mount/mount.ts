import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import type { MachineNav } from "@polyph/machine";
import { findDefaultQueryCache, type QueryCachePort } from "@polyph/query";
import type { RouterInstance } from "@polyph/router";
import { createMountRegistry, MountRegistryContext } from "../registry/registry";
import type { StoreInstance } from "../store/store";
import { assertContracts } from "./contract-checker";
import { buildIntrospection, type AppIntrospection } from "./introspector";
import { TraceReplayer } from "./replay";
import { flush, flushSync, registerPostFlush } from "./scheduler";
import {
  buildSnapshot,
  type AppSnapshot,
  type MountedSources,
} from "./snapshot-builder";
import { TraceCollector, type AppTraceEvent } from "./trace-collector";
import { DomConsistencyVerifier, type VerifyResult } from "./verify";

export type { A11yNode } from "./a11y";
export type { DomWriteTraceEvent } from "./dom-trace";
export type {
  AppIntrospection,
  BindingsIntrospection,
  ComponentTreeNode,
} from "./introspector";
export type {
  AppSnapshot,
  ComponentSnapshot,
  StoreSnapshot,
} from "./snapshot-builder";
export type { AppTraceEvent } from "./trace-collector";
export type { VerifyResult } from "./verify";

export interface MountOptions {
  readonly target?: Element;
  readonly verify?: boolean;
  readonly nav?: MachineNav;
  readonly router?: RouterInstance;
  readonly stores?: ReadonlyArray<StoreInstance<any, any, any>>;
  readonly queryCache?: QueryCachePort;
  /** Most DOM and query events kept for `log()`, per kind. Defaults to 500. */
  readonly maxTraceLength?: number;
}

export interface MountedApp {
  readonly container: Element;
  unmount(): void;
  flush(): Promise<void>;
  verify(): VerifyResult;
  snapshot(): AppSnapshot;
  introspect(): AppIntrospection;
  send(event: string, payload?: unknown): boolean;
  log(): ReadonlyArray<AppTraceEvent>;
  replay(events: ReadonlyArray<AppTraceEvent>): void;
}

const verifier = new DomConsistencyVerifier();
const replayer = new TraceReplayer();

export function mount(
  view: JSX.Element | (() => JSX.Element),
  options: MountOptions = {},
): MountedApp {
  const container = options.target ?? document.createElement("div");
  const ownsContainer = options.target === undefined;
  if (ownsContainer && document.body) {
    document.body.appendChild(container);
  }

  const registryState = createMountRegistry({
    nav: options.nav,
    router: options.router,
    stores: options.stores,
    queryCache: options.queryCache,
  });
  let unmounted = false;

  const getQueryCache = () => options.queryCache ?? findDefaultQueryCache();
  const sources: MountedSources = { container, registryState, getQueryCache };
  const takeSnapshot = () => buildSnapshot(sources);
  const introspect = () => buildIntrospection(sources);
  const traces = new TraceCollector(
    registryState,
    options.queryCache,
    options.maxTraceLength,
  );

  const disposeRender = render(() => {
    return MountRegistryContext.Provider({
      value: registryState.registry,
      get children() {
        return typeof view === "function" ? (view as () => JSX.Element)() : view;
      },
    });
  }, container);

  traces.trackDom(container);

  const verify = (): VerifyResult => {
    if (unmounted) {
      throw new Error("POLYPH_VERIFY: Cannot verify an unmounted app.");
    }
    const result = verifier.verify(
      container,
      registryState.components,
      registryState.eachRecords,
    );
    assertContracts(registryState.components, takeSnapshot);
    return result;
  };

  let unregisterVerifyHook: (() => void) | undefined;
  if (options.verify) {
    verify();
    unregisterVerifyHook = registerPostFlush(() => {
      if (!unmounted) {
        verify();
      }
    });
  }

  type DevHook = (event: {
    readonly type: "mount" | "update" | "unmount";
    readonly introspect?: () => AppIntrospection;
  }) => void;
  const devHook = (globalThis as Record<string, unknown>).__POLYPH_DEV_HOOK__ as
    | DevHook
    | undefined;
  let unregisterDevHook: (() => void) | undefined;
  if (typeof devHook === "function") {
    devHook({ type: "mount", introspect });
    unregisterDevHook = registerPostFlush(() => {
      if (!unmounted) {
        devHook({ type: "update", introspect });
      }
    });
  }

  return {
    container,
    unmount() {
      if (unmounted) return;
      unmounted = true;
      unregisterVerifyHook?.();
      unregisterDevHook?.();
      traces.dispose();
      disposeRender();
      if (ownsContainer && container.parentNode) {
        container.parentNode.removeChild(container);
      }
      registryState.clear();
      if (typeof devHook === "function") {
        devHook({ type: "unmount" });
      }
    },
    async flush() {
      await flush();
      flushSync();
    },
    verify,
    snapshot: takeSnapshot,
    introspect,
    send(event, payload) {
      const root = registryState.components.values().next().value as
        | { send: (e: string, p?: unknown) => boolean }
        | undefined;
      return root ? root.send(event, payload) : false;
    },
    log: () => traces.collect(),
    replay(events) {
      replayer.replay(
        {
          components: registryState.components,
          stores: registryState.storeRefCounts,
          router: registryState.getActiveRouter(),
          queryCache: getQueryCache(),
        },
        events,
      );
    },
  };
}
