import type { MountRegistry } from "../registry/registry";
import { createSignalMachineBridge } from "../store/signal-machine-bridge";
import type { StoreInstance, UsesMap } from "../store/store";

export function bindStores<U extends UsesMap>(
  uses: U | undefined,
  scopeOverrides: UsesMap,
  registry: MountRegistry | undefined,
  isDisposed: () => boolean,
): {
  viewStores: { readonly [K in keyof U]: U[K] };
  envStores: { readonly [K in keyof U]: U[K] };
  cleanup: () => void;
} {
  if (!uses) {
    return {
      viewStores: {} as { readonly [K in keyof U]: U[K] },
      envStores: {} as { readonly [K in keyof U]: U[K] },
      cleanup: () => {},
    };
  }

  const viewStores: Record<string, StoreInstance<any, any, any>> = {};
  const envStores: Record<string, StoreInstance<any, any, any>> = {};
  const cleanups: Array<() => void> = [];

  for (const [key, defaultStore] of Object.entries(uses)) {
    const resolved = scopeOverrides[key] ?? defaultStore;
    if (registry?.registerStore) {
      cleanups.push(registry.registerStore(resolved));
    }

    const bridge = createSignalMachineBridge(resolved, isDisposed);
    cleanups.push(bridge.dispose);

    viewStores[key] = {
      name: resolved.name,
      get state() {
        return bridge.state;
      },
      ctx: bridge.ctx,
      send: bridge.send,
      on: bridge.on,
      can: bridge.can,
      snapshot: () => resolved.snapshot(),
      trace: () => resolved.trace(),
      subscribe: (listener) => resolved.subscribe(listener),
      stop: () => resolved.stop(),
    };

    envStores[key] = resolved;
  }

  return {
    viewStores: viewStores as { readonly [K in keyof U]: U[K] },
    envStores: envStores as { readonly [K in keyof U]: U[K] },
    cleanup: () => {
      for (const fn of cleanups) {
        fn();
      }
    },
  };
}
