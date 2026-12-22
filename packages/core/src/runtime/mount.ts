import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import type { MachineNav, TraceEvent } from "@polyph/machine";
import type { RouterInstance, RouterStoreCtx } from "@polyph/router";
import {
  MountRegistryContext,
  type ComponentRuntimeRecord,
  type EmittedRecord,
  type MountRegistry,
} from "./component";
import type { EachVerifyRecord } from "../primitives/each";
import { flush, flushSync, registerPostFlush } from "./scheduler";
import type { StoreInstance } from "./store";

export interface MountOptions {
  readonly target?: Element;
  readonly verify?: boolean;
  readonly nav?: MachineNav;
  readonly router?: RouterInstance;
  readonly stores?: ReadonlyArray<StoreInstance<any, any, any>>;
}

export interface VerifyResult {
  readonly ok: true;
  readonly checkedNodes: number;
  readonly checkedEachLists: number;
  readonly checkedComponents: number;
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

export type AppTraceEvent = TraceEvent<any, any> & {
  readonly store?: string;
};

export interface AppSnapshot {
  readonly component: string | null;
  readonly state: string | null;
  readonly ctx: Record<string, unknown>;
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
  replay(events: ReadonlyArray<TraceEvent<any, any>>): void;
}

function verifyDOMConsistency(
  container: Element,
  components: ReadonlySet<ComponentRuntimeRecord>,
  eachRecords: ReadonlySet<EachVerifyRecord>,
): VerifyResult {
  if (!(container instanceof Node)) {
    throw new Error("POLYPH_VERIFY: Mount container is not a valid DOM Node.");
  }

  let checkedNodes = 0;
  let checkedEachLists = 0;

  for (const record of eachRecords) {
    const keys = record.getKeys();
    const seenKeys = new Set<string | number>();
    for (const k of keys) {
      if (seenKeys.has(k)) {
        throw new Error(
          `POLYPH_VERIFY: Duplicate key "${String(k)}" detected in <Each> after flush.`,
        );
      }
      seenKeys.add(k);
    }

    const nodes = record.getExpectedNodes();
    if (nodes.length > 0) {
      checkedEachLists += 1;
      let prev: Node | null = null;
      for (const node of nodes) {
        checkedNodes += 1;
        if (!container.contains(node)) {
          throw new Error(
            "POLYPH_VERIFY: <Each> expected DOM node is detached from mount container after flush.",
          );
        }
        if (prev !== null) {
          const pos = prev.compareDocumentPosition(node);
          // Node.DOCUMENT_POSITION_FOLLOWING === 4
          if ((pos & 4) === 0) {
            throw new Error(
              "POLYPH_VERIFY: <Each> DOM node order does not match keyed item order after flush.",
            );
          }
        }
        prev = node;
      }
    }
  }

  let checkedComponents = 0;
  for (const comp of components) {
    checkedComponents += 1;
    if (comp.isDisposed()) {
      throw new Error(
        `POLYPH_VERIFY: Component "${comp.name}" is still registered after disposal.`,
      );
    }
  }

  return {
    ok: true,
    checkedNodes,
    checkedEachLists,
    checkedComponents,
  };
}

export function mount(
  view: JSX.Element | (() => JSX.Element),
  options: MountOptions = {},
): MountedApp {
  const container = options.target ?? document.createElement("div");
  const ownsContainer = options.target === undefined;
  if (ownsContainer && document.body) {
    document.body.appendChild(container);
  }

  const components = new Set<ComponentRuntimeRecord>();
  const eachRecords = new Set<EachVerifyRecord>();
  const storeRefCounts = new Map<StoreInstance<any, any, any>, number>();
  const routerStack: RouterInstance[] = options.router ? [options.router] : [];
  if (options.router) {
    storeRefCounts.set(options.router.store, 1);
  }
  const getActiveRouter = (): RouterInstance | undefined =>
    routerStack.length > 0 ? routerStack[routerStack.length - 1] : undefined;
  for (const s of options.stores ?? []) {
    storeRefCounts.set(s, (storeRefCounts.get(s) ?? 0) + 1);
  }
  let unmounted = false;

  const registry: MountRegistry = {
    get nav() {
      return options.nav ?? getActiveRouter()?.nav;
    },
    registerComponent(record) {
      components.add(record);
      return () => {
        components.delete(record);
      };
    },
    registerEach(record) {
      eachRecords.add(record);
      return () => {
        eachRecords.delete(record);
      };
    },
    registerStore(storeInst) {
      storeRefCounts.set(storeInst, (storeRefCounts.get(storeInst) ?? 0) + 1);
      return () => {
        const count = storeRefCounts.get(storeInst) ?? 0;
        if (count <= 1) {
          storeRefCounts.delete(storeInst);
        } else {
          storeRefCounts.set(storeInst, count - 1);
        }
      };
    },
    registerRouter(routerInst) {
      routerStack.push(routerInst);
      const unsubStore = registry.registerStore!(routerInst.store);
      return () => {
        unsubStore();
        const idx = routerStack.lastIndexOf(routerInst);
        if (idx !== -1) {
          routerStack.splice(idx, 1);
        }
      };
    },
  };

  const disposeRender = render(() => {
    return MountRegistryContext.Provider({
      value: registry,
      get children() {
        return typeof view === "function" ? (view as () => JSX.Element)() : view;
      },
    });
  }, container);

  const verify = (): VerifyResult => {
    if (unmounted) {
      throw new Error("POLYPH_VERIFY: Cannot verify an unmounted app.");
    }
    return verifyDOMConsistency(container, components, eachRecords);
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
      disposeRender();
      if (ownsContainer && container.parentNode) {
        container.parentNode.removeChild(container);
      }
      components.clear();
      eachRecords.clear();
      storeRefCounts.clear();
    },
    async flush() {
      await flush();
      flushSync();
    },
    verify,
    snapshot() {
      const list = Array.from(components).map((c) => c.snapshot());
      const root = list[0];
      const stores: Record<string, StoreSnapshot> = {};
      for (const storeInst of storeRefCounts.keys()) {
        stores[storeInst.name] = {
          store: storeInst.name,
          state: storeInst.state,
          ctx: storeInst.ctx,
        };
      }
      const activeRouter = getActiveRouter();
      return {
        component: root?.component ?? null,
        state: root?.state ?? null,
        ctx: root?.ctx ?? {},
        components: list,
        stores,
        route: activeRouter ? activeRouter.store.ctx : null,
      };
    },
    log() {
      const events: AppTraceEvent[] = [];
      for (const comp of components) {
        events.push(...comp.trace());
      }
      for (const storeInst of storeRefCounts.keys()) {
        for (const ev of storeInst.trace()) {
          events.push({ ...ev, store: storeInst.name });
        }
      }
      return events.sort((a, b) => a.timestamp - b.timestamp);
    },
    replay(events) {
      const root = Array.from(components)[0];
      if (!root) return;
      for (const ev of events) {
        if (ev.type === "transition" && ev.event !== "invoke.done" && ev.event !== "invoke.error" && !ev.event.startsWith("after:")) {
          root.send(ev.event, ev.payload);
        }
      }
    },
  };
}
