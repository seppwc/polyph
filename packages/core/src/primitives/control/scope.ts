import { createContext, onCleanup, useContext, type JSX } from "solid-js";
import { MountRegistryContext } from "../../runtime/registry/registry";
import type { StoresMap } from "../../runtime/store/store";

export const ScopeContext = createContext<StoresMap>({});

export interface ScopeProps {
  readonly stores: StoresMap;
  readonly children?: JSX.Element;
}

export function Scope(props: ScopeProps): JSX.Element {
  const parentOverrides = useContext(ScopeContext);
  const registry = useContext(MountRegistryContext);

  const merged: StoresMap = {
    ...parentOverrides,
    ...props.stores,
  };

  if (registry?.registerStore) {
    const unsubs: Array<() => void> = [];
    for (const storeInst of Object.values(props.stores)) {
      unsubs.push(registry.registerStore(storeInst));
    }
    onCleanup(() => {
      for (const unsub of unsubs) {
        unsub();
      }
    });
  }

  return ScopeContext.Provider({
    value: merged,
    get children() {
      return props.children;
    },
  });
}
