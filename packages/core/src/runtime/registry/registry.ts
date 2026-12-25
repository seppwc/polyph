import { createContext } from "solid-js";
import type { MachineNav, TraceEvent } from "@polyph/machine";
import type { QueryCachePort } from "@polyph/query";
import type { RouterInstance } from "@polyph/router";
import type { FormSnapshot } from "../component/form";
import type { TaskSnapshot } from "../component/tasks";
import type { AnyStoreInstance } from "../store/store";

export interface EmittedRecord {
  readonly event: string;
  readonly payload?: unknown;
  readonly timestamp: number;
}

export interface ComponentBindingsInfo {
  readonly stores: Readonly<Record<string, { readonly store: string; readonly state: string }>>;
  readonly props: ReadonlyArray<string>;
  readonly states: ReadonlyArray<string>;
}

export interface ComponentContractLike {
  readonly never?: ReadonlyArray<(snap: any) => boolean>;
}

export interface ComponentRuntimeRecord {
  readonly id?: string;
  readonly parentId?: string | null;
  readonly name: string;
  readonly snapshot: () => {
    readonly component: string;
    readonly state: string | null;
    readonly ctx: Record<string, unknown>;
    readonly tasks?: Readonly<Record<string, TaskSnapshot>>;
    readonly form?: FormSnapshot;
    readonly emitted: ReadonlyArray<EmittedRecord>;
  };
  readonly bindings?: () => ComponentBindingsInfo;
  readonly contract?: ComponentContractLike;
  readonly trace: () => ReadonlyArray<TraceEvent<any, any>>;
  readonly isDisposed: () => boolean;
  readonly send: (event: string, payload?: unknown) => boolean;
}

export const ParentComponentContext = createContext<string | null>(null);

export type EachKey = string | number;

export interface EachVerifyRecord {
  readonly getExpectedNodes: () => Node[];
  readonly getKeys: () => EachKey[];
}

export interface MountRegistry {
  registerComponent(record: ComponentRuntimeRecord): () => void;
  registerEach?(record: EachVerifyRecord): () => void;
  registerStore?(store: AnyStoreInstance): () => void;
  registerRouter?(router: RouterInstance): () => void;
  nav?: MachineNav;
  readonly queryCache?: QueryCachePort;
}

export const MountRegistryContext = createContext<MountRegistry | undefined>(
  undefined,
);

export interface CreateMountRegistryOptions {
  readonly nav?: MachineNav;
  readonly router?: RouterInstance;
  readonly stores?: ReadonlyArray<AnyStoreInstance>;
  readonly queryCache?: QueryCachePort;
}

export interface MountRegistryState {
  readonly registry: MountRegistry;
  readonly components: Set<ComponentRuntimeRecord>;
  readonly eachRecords: Set<EachVerifyRecord>;
  readonly storeRefCounts: Map<AnyStoreInstance, number>;
  readonly getActiveRouter: () => RouterInstance | undefined;
  clear(): void;
}

export function createMountRegistry(
  options: CreateMountRegistryOptions = {},
): MountRegistryState {
  const components = new Set<ComponentRuntimeRecord>();
  const eachRecords = new Set<EachVerifyRecord>();
  const storeRefCounts = new Map<AnyStoreInstance, number>();
  const routerStack: RouterInstance[] = options.router ? [options.router] : [];

  if (options.router) {
    storeRefCounts.set(options.router.store, 1);
  }

  const getActiveRouter = (): RouterInstance | undefined =>
    routerStack.length > 0 ? routerStack[routerStack.length - 1] : undefined;

  for (const s of options.stores ?? []) {
    storeRefCounts.set(s, (storeRefCounts.get(s) ?? 0) + 1);
  }

  const registry: MountRegistry = {
    get nav() {
      return options.nav ?? getActiveRouter()?.nav;
    },
    queryCache: options.queryCache,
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

  return {
    registry,
    components,
    eachRecords,
    storeRefCounts,
    getActiveRouter,
    clear() {
      components.clear();
      eachRecords.clear();
      storeRefCounts.clear();
    },
  };
}
