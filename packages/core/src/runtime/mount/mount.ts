import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import type { MachineNav, TraceEvent } from "@polyph/machine";
import {
  getDefaultQueryCache,
  getRegisteredApiSchemas,
  type ApiSchemaSummary,
  type QueryCacheEvent,
  type QueryCachePort,
  type QueryCacheSnapshotEntry,
} from "@polyph/query";
import type {
  NavTraceEvent,
  RouteIntrospectionEntry,
  RouterInstance,
  RouterStoreCtx,
} from "@polyph/router";
import {
  createMountRegistry,
  MountRegistryContext,
  type ComponentBindingsInfo,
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

export interface ComponentTreeNode {
  readonly id: string;
  readonly component: string;
  readonly state: string | null;
  readonly ctx: Record<string, unknown>;
  readonly emitted: ReadonlyArray<EmittedRecord>;
  readonly bindings: ComponentBindingsInfo;
  readonly children: ReadonlyArray<ComponentTreeNode>;
}

export interface BindingsIntrospection {
  readonly components: ReadonlyArray<{
    readonly id: string;
    readonly component: string;
    readonly parentId: string | null;
    readonly state: string | null;
    readonly stores: Readonly<
      Record<string, { readonly store: string; readonly state: string }>
    >;
    readonly props: ReadonlyArray<string>;
    readonly states: ReadonlyArray<string>;
  }>;
  readonly queries: ReadonlyArray<{
    readonly key: string;
    readonly endpoint: string;
    readonly status: "loading" | "error" | "ready";
  }>;
}

export interface AppIntrospection {
  readonly component: string | null;
  readonly state: string | null;
  readonly ctx: Record<string, unknown>;
  readonly a11y: ReadonlyArray<A11yNode>;
  readonly query: Record<string, QueryCacheSnapshotEntry>;
  readonly componentTree: ReadonlyArray<ComponentTreeNode>;
  readonly bindings: BindingsIntrospection;
  readonly stores: Record<string, StoreSnapshot>;
  readonly route: RouterStoreCtx | null;
  readonly routes: ReadonlyArray<RouteIntrospectionEntry>;
  readonly api: ReadonlyArray<ApiSchemaSummary>;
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
    queryCache: options.queryCache,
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

  const buildSnapshot = (): AppSnapshot => {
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
  };

  const verify = (): VerifyResult => {
    if (unmounted) {
      throw new Error("POLYPH_VERIFY: Cannot verify an unmounted app.");
    }
    const result = verifier.verify(
      container,
      registryState.components,
      registryState.eachRecords,
    );
    const hasContracts = Array.from(registryState.components).some(
      (c) => c.contract?.never && c.contract.never.length > 0,
    );
    if (hasContracts) {
      const snap = buildSnapshot();
      for (const comp of registryState.components) {
        const neverList = comp.contract?.never;
        if (!neverList) continue;
        for (let i = 0; i < neverList.length; i += 1) {
          const pred = neverList[i]!;
          if (pred(snap)) {
            throw new Error(
              `POLYPH_CONTRACT: Component "${comp.name}" violated contract.never[${i}].`,
            );
          }
        }
      }
    }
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

  const buildIntrospection = (): AppIntrospection => {
    const snap = buildSnapshot();
    const activeRouter = registryState.getActiveRouter();
    const nodeById = new Map<
      string,
      ComponentTreeNode & { readonly children: ComponentTreeNode[] }
    >();
    const roots: ComponentTreeNode[] = [];
    const componentBindings: Array<BindingsIntrospection["components"][number]> =
      [];

    let fallbackIdx = 0;
    for (const comp of registryState.components) {
      fallbackIdx += 1;
      const id = comp.id ?? `${comp.name}#${fallbackIdx}`;
      const parentId = comp.parentId ?? null;
      const compSnap = toSerializable(comp.snapshot());
      const bindings: ComponentBindingsInfo = toSerializable(
        comp.bindings?.() ?? { stores: {}, props: [], states: [] },
      );

      componentBindings.push({
        id,
        component: compSnap.component,
        parentId,
        state: compSnap.state,
        stores: bindings.stores,
        props: bindings.props,
        states: bindings.states,
      });

      const node: ComponentTreeNode & { readonly children: ComponentTreeNode[] } =
        {
          id,
          component: compSnap.component,
          state: compSnap.state,
          ctx: compSnap.ctx,
          emitted: compSnap.emitted,
          bindings,
          children: [],
        };
      nodeById.set(id, node);
    }

    fallbackIdx = 0;
    for (const comp of registryState.components) {
      fallbackIdx += 1;
      const id = comp.id ?? `${comp.name}#${fallbackIdx}`;
      const parentId = comp.parentId ?? null;
      const node = nodeById.get(id)!;
      if (parentId && nodeById.has(parentId)) {
        nodeById.get(parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }

    const queryBindings = Object.values(snap.query).map((q) => ({
      key: q.key,
      endpoint: q.endpoint,
      status: q.status,
    }));

    return {
      component: snap.component,
      state: snap.state,
      ctx: snap.ctx,
      a11y: snap.a11y,
      query: snap.query,
      componentTree: roots,
      bindings: {
        components: componentBindings,
        queries: queryBindings,
      },
      stores: snap.stores,
      route: snap.route,
      routes: toSerializable(activeRouter?.getRouteTable?.() ?? []),
      api: toSerializable(getRegisteredApiSchemas()),
    };
  };

  type DevHook = (event: {
    readonly type: "mount" | "update" | "unmount";
    readonly introspect?: () => AppIntrospection;
  }) => void;
  const devHook = (globalThis as Record<string, unknown>).__POLYPH_DEV_HOOK__ as
    | DevHook
    | undefined;
  let unregisterDevHook: (() => void) | undefined;
  if (typeof devHook === "function") {
    devHook({ type: "mount", introspect: buildIntrospection });
    unregisterDevHook = registerPostFlush(() => {
      if (!unmounted) {
        devHook({ type: "update", introspect: buildIntrospection });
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
      unsubQueryEvents?.();
      domTracker.disconnect();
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
    snapshot: buildSnapshot,
    introspect: buildIntrospection,
    send(event, payload) {
      const root = registryState.components.values().next().value as
        | { send: (e: string, p?: unknown) => boolean }
        | undefined;
      return root ? root.send(event, payload) : false;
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
