import type { MachineInstance } from "@polyph/machine";
import {
  createSignalMachineBridge,
  type SignalMachineBridge,
} from "./signal-machine-bridge";
import type { AnyStoreInstance } from "./store";

interface SharedBridge {
  readonly bridge: SignalMachineBridge<any, any, any>;
  users: number;
}

const bridgesByStore = new WeakMap<AnyStoreInstance, SharedBridge>();

/**
 * Returns the reactive bridge every component using `store` shares. Call
 * `release` once per acquire; the last release disposes the bridge.
 */
export function acquireStoreBridge(store: AnyStoreInstance): {
  readonly bridge: SignalMachineBridge<any, any, any>;
  readonly release: () => void;
} {
  let shared = bridgesByStore.get(store);
  if (shared) {
    shared.bridge.applyPending();
  } else {
    let disposed = false;
    const bridge = createSignalMachineBridge<any, any, any>(
      store as MachineInstance<any, any, any>,
      () => disposed,
    );
    shared = {
      bridge: {
        get state() {
          return bridge.state;
        },
        ctx: bridge.ctx,
        send: bridge.send,
        can: bridge.can,
        applyPending: bridge.applyPending,
        dispose() {
          disposed = true;
          bridge.dispose();
        },
      },
      users: 0,
    };
    bridgesByStore.set(store, shared);
  }

  const acquired = shared;
  acquired.users += 1;
  return {
    bridge: acquired.bridge,
    release() {
      acquired.users -= 1;
      if (acquired.users === 0) {
        bridgesByStore.delete(store);
        acquired.bridge.dispose();
      }
    },
  };
}
