import type { MountRegistry } from "../registry/registry";
import { acquireStoreBridge } from "../store/shared-store-bridge";
import type { AnyStoreInstance, StoresMap } from "../store/store";

export function bindStores<S extends StoresMap>(
  stores: S | undefined,
  scopeOverrides: StoresMap,
  registry: MountRegistry | undefined,
): {
  viewStores: { readonly [K in keyof S]: S[K] };
  envStores: { readonly [K in keyof S]: S[K] };
  cleanup: () => void;
} {
  if (!stores) {
    return {
      viewStores: {} as { readonly [K in keyof S]: S[K] },
      envStores: {} as { readonly [K in keyof S]: S[K] },
      cleanup: () => {},
    };
  }

  const viewStores: Record<string, AnyStoreInstance> = {};
  const envStores: Record<string, AnyStoreInstance> = {};
  const cleanups: Array<() => void> = [];

  for (const [key, defaultStore] of Object.entries(stores)) {
    const resolved = scopeOverrides[key] ?? defaultStore;
    if (registry?.registerStore) {
      cleanups.push(registry.registerStore(resolved));
    }

    const { bridge, release } = acquireStoreBridge(resolved);
    cleanups.push(release);

    viewStores[key] = {
      name: resolved.name,
      events: resolved.events,
      get state() {
        return bridge.state;
      },
      ctx: bridge.ctx,
      send: bridge.send,
      can: bridge.can,
      snapshot: () => resolved.snapshot(),
      trace: () => resolved.trace(),
      subscribe: (listener) => resolved.subscribe(listener),
      stop: () => resolved.stop(),
    };

    envStores[key] = resolved;
  }

  return {
    viewStores: viewStores as { readonly [K in keyof S]: S[K] },
    envStores: envStores as { readonly [K in keyof S]: S[K] },
    cleanup: () => {
      for (const fn of cleanups) {
        fn();
      }
    },
  };
}
