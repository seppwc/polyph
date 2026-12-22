import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import type { MachineNav, TraceEvent } from "@polyph/machine";
import type { RouterInstance, RouterStoreCtx } from "@polyph/router";
import {
  createMountRegistry,
  MountRegistryContext,
  type EmittedRecord,
} from "../registry/registry";
import type { StoreInstance } from "../store/store";
import { TraceReplayer } from "./replay";
import { flush, flushSync, registerPostFlush } from "./scheduler";
import { DomConsistencyVerifier, type VerifyResult } from "./verify";

export type { VerifyResult } from "./verify";

export interface MountOptions {
  readonly target?: Element;
  readonly verify?: boolean;
  readonly nav?: MachineNav;
  readonly router?: RouterInstance;
  readonly stores?: ReadonlyArray<StoreInstance<any, any, any>>;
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

  const disposeRender = render(() => {
    return MountRegistryContext.Provider({
      value: registryState.registry,
      get children() {
        return typeof view === "function" ? (view as () => JSX.Element)() : view;
      },
    });
  }, container);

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
      const list = Array.from(registryState.components).map((c) => c.snapshot());
      const root = list[0];
      const stores: Record<string, StoreSnapshot> = {};
      for (const storeInst of registryState.storeRefCounts.keys()) {
        stores[storeInst.name] = {
          store: storeInst.name,
          state: storeInst.state,
          ctx: storeInst.ctx,
        };
      }
      const activeRouter = registryState.getActiveRouter();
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
      for (const comp of registryState.components) {
        events.push(...comp.trace());
      }
      for (const storeInst of registryState.storeRefCounts.keys()) {
        for (const ev of storeInst.trace()) {
          events.push({ ...ev, store: storeInst.name });
        }
      }
      return events.sort((a, b) => a.timestamp - b.timestamp);
    },
    replay(events) {
      replayer.replay(registryState.components, events);
    },
  };
}
