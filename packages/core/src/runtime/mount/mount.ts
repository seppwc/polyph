import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import type { MachineNav, TraceEvent } from "@polyph/machine";
import {
  getDefaultQueryCache,
  type QueryCacheEvent,
  type QueryCachePort,
  type QueryCacheSnapshotEntry,
} from "@polyph/query";
import type {
  NavTraceEvent,
  RouterInstance,
  RouterStoreCtx,
} from "@polyph/router";
import {
  createMountRegistry,
  MountRegistryContext,
  type EmittedRecord,
} from "../registry/registry";
import type { StoreInstance } from "../store/store";
import { extractA11yTree, type A11yNode } from "./a11y";
import { DomWriteTracker, type DomWriteTraceEvent } from "./dom-trace";
import { TraceReplayer } from "./replay";
import { flush, flushSync, registerPostFlush } from "./scheduler";
import { DomConsistencyVerifier, type VerifyResult } from "./verify";

export type { A11yNode } from "./a11y";
export type { DomWriteTraceEvent } from "./dom-trace";
export type { VerifyResult } from "./verify";

export interface MountOptions {
  readonly target?: Element;
  readonly verify?: boolean;
  readonly nav?: MachineNav;
  readonly router?: RouterInstance;
  readonly stores?: ReadonlyArray<StoreInstance<any, any, any>>;
  readonly queryCache?: QueryCachePort;
}

export interface ComponentSnapshot {
  readonly component: string;
  readonly state: string | null;
  readonly ctx: Record<string, unknown>;
  readonly emitted: ReadonlyArray<EmittedRecord>;
}

export interface StoreSnapshot {
  readonly store: string;
  readonly state: string;
  readonly ctx: Record<string, unknown>;
}

export type AppTraceEvent =
  | (TraceEvent<any, any> & {
      readonly store?: string;
      readonly component?: string;
      readonly componentIndex?: number;
    })
  | QueryCacheEvent
  | NavTraceEvent
  | DomWriteTraceEvent;

export interface AppSnapshot {
  readonly component: string | null;
  readonly state: string | null;
  readonly ctx: Record<string, unknown>;
  readonly a11y: ReadonlyArray<A11yNode>;
  readonly query: Record<string, QueryCacheSnapshotEntry>;
  readonly components: ReadonlyArray<ComponentSnapshot>;
  readonly stores: Record<string, StoreSnapshot>;
  readonly route: RouterStoreCtx | null;
}

export interface MountedApp {
  readonly container: Element;
  unmount(): void;
  flush(): Promise<void>;
  verify(): VerifyResult;
  snapshot(): AppSnapshot;
  log(): ReadonlyArray<AppTraceEvent>;
  replay(events: ReadonlyArray<AppTraceEvent>): void;
}

function toSerializable<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }
  const t = typeof value;
  if (t === "string" || t === "number" || t === "boolean") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString() as unknown as T;
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message } as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => toSerializable(item)) as unknown as T;
  }
  if (t === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === "function" || typeof v === "symbol") continue;
      out[k] = toSerializable(v);
    }
    return out as T;
  }
  return undefined as unknown as T;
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
  });
  let unmounted = false;

  const queryCache = options.queryCache ?? getDefaultQueryCache();
  const queryEvents: QueryCacheEvent[] = [];
  const unsubQueryEvents = queryCache.subscribeEvents?.((ev) => {
    if (!unmounted) {
      queryEvents.push(ev);
    }
  });

  const disposeRender = render(() => {
    return MountRegistryContext.Provider({
      value: registryState.registry,
      get children() {
        return typeof view === "function" ? (view as () => JSX.Element)() : view;
      },
    });
  }, container);

  const domTracker = new DomWriteTracker(container);

  const verify = (): VerifyResult => {
    if (unmounted) {
      throw new Error("POLYPH_VERIFY: Cannot verify an unmounted app.");
    }
    return verifier.verify(
      container,
      registryState.components,
      registryState.eachRecords,
    );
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

  return {
    container,
    unmount() {
      if (unmounted) return;
      unmounted = true;
      unregisterVerifyHook?.();
      unsubQueryEvents?.();
      domTracker.disconnect();
      disposeRender();
      if (ownsContainer && container.parentNode) {
        container.parentNode.removeChild(container);
      }
      registryState.clear();
    },
    async flush() {
      await flush();
      flushSync();
    },
    verify,
    snapshot() {
      const list = Array.from(registryState.components).map((c) =>
        toSerializable(c.snapshot()),
      );
      const root = list[0];
      const stores: Record<string, StoreSnapshot> = {};
      for (const storeInst of registryState.storeRefCounts.keys()) {
        stores[storeInst.name] = toSerializable({
          store: storeInst.name,
          state: storeInst.state,
          ctx: storeInst.ctx,
        });
      }
      const activeRouter = registryState.getActiveRouter();
      const activeCache = options.queryCache ?? getDefaultQueryCache();
      const querySnap = toSerializable(activeCache.getSnapshot?.() ?? {});
      return {
        component: root?.component ?? null,
        state: root?.state ?? null,
        ctx: root?.ctx ?? {},
        a11y: extractA11yTree(container),
        query: querySnap,
        components: list,
        stores,
        route: activeRouter ? toSerializable(activeRouter.store.ctx) : null,
      };
    },
    log() {
      const events: AppTraceEvent[] = [];
      const nameCounts = new Map<string, number>();
      for (const comp of registryState.components) {
        const idx = nameCounts.get(comp.name) ?? 0;
        nameCounts.set(comp.name, idx + 1);
        for (const ev of comp.trace()) {
          events.push({
            ...ev,
            component: comp.name,
            componentIndex: idx,
          });
        }
      }
      for (const storeInst of registryState.storeRefCounts.keys()) {
        for (const ev of storeInst.trace()) {
          events.push({ ...ev, store: storeInst.name });
        }
      }
      const activeRouter = registryState.getActiveRouter();
      if (activeRouter?.navTrace) {
        events.push(...activeRouter.navTrace());
      }
      events.push(...queryEvents);
      events.push(...domTracker.drain());
      return events.sort((a, b) => a.timestamp - b.timestamp);
    },
    replay(events) {
      replayer.replay(
        {
          components: registryState.components,
          stores: registryState.storeRefCounts,
          router: registryState.getActiveRouter(),
          queryCache: options.queryCache ?? getDefaultQueryCache(),
        },
        events,
      );
    },
  };
}
