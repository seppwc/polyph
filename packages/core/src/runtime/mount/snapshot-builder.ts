import type { QueryCachePort, QueryCacheSnapshotEntry } from "@polyph/query";
import type { RouterStoreCtx } from "@polyph/router";
import type { EmittedRecord, MountRegistryState } from "../registry/registry";
import { extractA11yTree, type A11yNode } from "./a11y";
import { toSerializable } from "./serializable";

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

/** What a mounted app is read from. */
export interface MountedSources {
  readonly container: Element;
  readonly registryState: MountRegistryState;
  readonly getQueryCache: () => QueryCachePort;
}

export function buildSnapshot({
  container,
  registryState,
  getQueryCache,
}: MountedSources): AppSnapshot {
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
  const activeCache = getQueryCache();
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
}
