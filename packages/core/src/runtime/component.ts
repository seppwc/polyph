import {
  createContext,
  createSignal,
  onCleanup,
  untrack,
  useContext,
  type JSX,
} from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import {
  machine,
  type MachineInstance,
  type MachineNav,
  type MachineSnapshot,
  type StateConfig,
  type TraceEvent,
} from "@polyph/machine";
import {
  adaptStandardSchema,
  type AnyStandardSchema,
  type StandardSchemaV1,
} from "@polyph/schema";
import type { EachVerifyRecord } from "../primitives/each";
import { scheduleUpdate } from "./scheduler";
import {
  ScopeContext,
  type StoreInstance,
  type UsesMap,
} from "./store";

export type PropsSchemaMap = Record<string, AnyStandardSchema>;

type OptionalKeys<T> = {
  [K in keyof T]-?: undefined extends T[K] ? K : never;
}[keyof T];

type RequiredKeys<T> = Exclude<keyof T, OptionalKeys<T>>;

export type InferInputProps<P extends PropsSchemaMap> = {
  [K in RequiredKeys< {
    [K2 in keyof P]: P[K2] extends { ast: { kind: "event" } }
      ? StandardSchemaV1.InferInput<P[K2]> | undefined
      : StandardSchemaV1.InferInput<P[K2]>;
  }>]: P[K] extends { ast: { kind: "event" } }
    ? StandardSchemaV1.InferInput<P[K]> | undefined
    : StandardSchemaV1.InferInput<P[K]>;
} & {
  [K in OptionalKeys<{
    [K2 in keyof P]: P[K2] extends { ast: { kind: "event" } }
      ? StandardSchemaV1.InferInput<P[K2]> | undefined
      : StandardSchemaV1.InferInput<P[K2]>;
  }>]?: P[K] extends { ast: { kind: "event" } }
    ? StandardSchemaV1.InferInput<P[K]> | undefined
    : StandardSchemaV1.InferInput<P[K]>;
};

export type InferOutputProps<P extends PropsSchemaMap> = {
  readonly [K in keyof P]: StandardSchemaV1.InferOutput<P[K]>;
};

type EventPropKeys<P extends PropsSchemaMap> = {
  [K in keyof P]: P[K] extends { ast: { kind: "event" } } ? K : never;
}[keyof P] &
  string;

type EventPayload<P extends PropsSchemaMap, K extends keyof P> =
  StandardSchemaV1.InferOutput<P[K]> extends (payload: infer Arg) => void
    ? Arg
    : undefined;

type ExtractEvents<States> = {
  [S in keyof States]: States[S] extends { on?: infer On }
    ? On extends Record<string, unknown>
      ? keyof On & string
      : never
    : never;
}[keyof States];

export interface EmittedRecord {
  readonly event: string;
  readonly payload?: unknown;
  readonly timestamp: number;
}

export interface ComponentRuntimeRecord {
  readonly name: string;
  readonly snapshot: () => {
    readonly component: string;
    readonly state: string | null;
    readonly ctx: Record<string, unknown>;
    readonly emitted: ReadonlyArray<EmittedRecord>;
  };
  readonly trace: () => ReadonlyArray<TraceEvent<any, any>>;
  readonly isDisposed: () => boolean;
  readonly send: (event: string, payload?: unknown) => boolean;
}

export interface MountRegistry {
  registerComponent(record: ComponentRuntimeRecord): () => void;
  registerEach?(record: EachVerifyRecord): () => void;
  registerStore?(store: StoreInstance<any, any, any>): () => void;
  nav?: MachineNav;
}

export const MountRegistryContext = createContext<MountRegistry | undefined>(
  undefined,
);

export type InferStores<U extends UsesMap> = {
  readonly [K in keyof U]: U[K];
};

export interface ViewContext<
  P extends PropsSchemaMap,
  Ctx extends Record<string, unknown>,
  StateName extends string,
  EventName extends string,
  U extends UsesMap = Record<string, never>,
> {
  readonly props: InferOutputProps<P>;
  readonly state: StateName;
  readonly ctx: Ctx;
  readonly stores: InferStores<U>;
  readonly send: (event: EventName | (string & {}), payload?: unknown) => boolean;
  readonly on: (event: EventName | (string & {})) => (payload?: unknown) => void;
  readonly can: (event: EventName | (string & {}), payload?: unknown) => boolean;
  readonly emit: <K extends EventPropKeys<P>>(
    event: K,
    ...args: EventPayload<P, K> extends undefined
      ? [payload?: undefined]
      : [payload: EventPayload<P, K>]
  ) => void;
}

export interface StatefulComponentDef<
  P extends PropsSchemaMap,
  Ctx extends Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<Ctx, keyof States & string, InferOutputProps<P>, InferStores<U>>
  >,
  U extends UsesMap = Record<string, never>,
> {
  readonly props?: P;
  readonly uses?: U;
  readonly initial: keyof States & string;
  readonly ctx?: Ctx | ((props: InferOutputProps<P>) => Ctx);
  readonly states: States;
  readonly view: (
    vc: ViewContext<
      P,
      Ctx,
      keyof States & string,
      ExtractEvents<States>,
      U
    >,
  ) => JSX.Element;
}

export interface StatelessComponentDef<
  P extends PropsSchemaMap,
  U extends UsesMap = Record<string, never>,
> {
  readonly props?: P;
  readonly uses?: U;
  readonly initial?: undefined;
  readonly ctx?: undefined;
  readonly states?: undefined;
  readonly view: (
    vc: ViewContext<P, Record<string, never>, never, never, U>,
  ) => JSX.Element;
}

export type PolyphComponent<P extends PropsSchemaMap = PropsSchemaMap> = ((
  props: InferInputProps<P>,
) => JSX.Element) & {
  readonly displayName: string;
};

function isEventSchema(schema: AnyStandardSchema): boolean {
  const ast = (schema as { ast?: { kind?: unknown } }).ast;
  return Boolean(ast && ast.kind === "event");
}

function clonePlain<T extends Record<string, unknown>>(obj: T): T {
  return { ...obj };
}

function parseProps<P extends PropsSchemaMap>(
  schemaMap: P | undefined,
  rawProps: Record<string, unknown>,
): InferOutputProps<P> {
  if (!schemaMap) {
    return rawProps as InferOutputProps<P>;
  }
  const result: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(schemaMap)) {
    const rawVal = rawProps[key];
    if (isEventSchema(schema)) {
      if (rawVal !== undefined && typeof rawVal !== "function") {
        throw new Error(
          `Invalid event prop "${key}": expected function, received ${typeof rawVal}`,
        );
      }
      result[key] = rawVal;
    } else {
      result[key] = adaptStandardSchema(schema).parse(rawVal);
    }
  }
  return result as InferOutputProps<P>;
}

function createReactivePropsProxy<P extends PropsSchemaMap>(
  schemaMap: P | undefined,
  rawProps: Record<string, unknown>,
): InferOutputProps<P> {
  if (!schemaMap) {
    return rawProps as InferOutputProps<P>;
  }
  return new Proxy({} as Record<string, unknown>, {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      const schema = schemaMap[prop];
      const rawVal = rawProps[prop];
      if (!schema) {
        return rawVal;
      }
      if (isEventSchema(schema)) {
        if (rawVal !== undefined && typeof rawVal !== "function") {
          throw new Error(
            `Invalid event prop "${prop}": expected function, received ${typeof rawVal}`,
          );
        }
        return rawVal;
      }
      return adaptStandardSchema(schema).parse(rawVal);
    },
    ownKeys() {
      return Object.keys(schemaMap);
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop === "string" && prop in schemaMap) {
        return { enumerable: true, configurable: true };
      }
      return undefined;
    },
  }) as InferOutputProps<P>;
}

function bindStores<U extends UsesMap>(
  uses: U | undefined,
  scopeOverrides: UsesMap,
  registry: MountRegistry | undefined,
  isDisposed: () => boolean,
): {
  viewStores: InferStores<U>;
  envStores: InferStores<U>;
  cleanup: () => void;
} {
  if (!uses) {
    return {
      viewStores: {} as InferStores<U>,
      envStores: {} as InferStores<U>,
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

    const [stateSig, setStateSig] = createSignal(resolved.state);
    const [ctxStore, setCtxStore] = createStore<Record<string, unknown>>(
      clonePlain(resolved.ctx),
    );
    const [canTick, setCanTick] = createSignal(0);

    const unsub = resolved.subscribe((snap) => {
      scheduleUpdate(() => {
        if (isDisposed()) return;
        setStateSig(() => snap.state);
        setCtxStore(reconcile(snap.ctx));
        setCanTick((n) => n + 1);
      });
    });
    cleanups.push(unsub);

    viewStores[key] = {
      name: resolved.name,
      get state() {
        return stateSig();
      },
      ctx: ctxStore,
      send: (event, payload) => resolved.send(event, payload),
      on: (event) => resolved.on(event),
      can: (event, payload) => {
        canTick();
        return resolved.can(event, payload);
      },
      snapshot: () => resolved.snapshot(),
      trace: () => resolved.trace(),
      subscribe: (listener) => resolved.subscribe(listener),
      stop: () => resolved.stop(),
    };

    envStores[key] = resolved;
  }

  return {
    viewStores: viewStores as InferStores<U>,
    envStores: envStores as InferStores<U>,
    cleanup: () => {
      for (const fn of cleanups) {
        fn();
      }
    },
  };
}

export function component<
  P extends PropsSchemaMap = Record<string, never>,
  Ctx extends Record<string, unknown> = Record<string, never>,
  States extends Record<
    string,
    StateConfig<Ctx, keyof States & string, InferOutputProps<P>, InferStores<U>>
  > = Record<string, StateConfig<Ctx, string, InferOutputProps<P>, InferStores<Record<string, never>>>>,
  U extends UsesMap = Record<string, never>,
>(
  name: string,
  def: StatefulComponentDef<P, Ctx, States, U>,
): PolyphComponent<P>;

export function component<
  P extends PropsSchemaMap = Record<string, never>,
  U extends UsesMap = Record<string, never>,
>(
  name: string,
  def: StatelessComponentDef<P, U>,
): PolyphComponent<P>;

export function component<
  P extends PropsSchemaMap = Record<string, never>,
  Ctx extends Record<string, unknown> = Record<string, never>,
  States extends Record<
    string,
    StateConfig<Ctx, keyof States & string, InferOutputProps<P>, InferStores<U>>
  > = Record<string, StateConfig<Ctx, string, InferOutputProps<P>, InferStores<Record<string, never>>>>,
  U extends UsesMap = Record<string, never>,
>(
  name: string,
  def: StatefulComponentDef<P, Ctx, States, U> | StatelessComponentDef<P, U>,
): PolyphComponent<P> {
  const ComponentFn = (rawProps: InferInputProps<P>): JSX.Element => {
    const registry = useContext(MountRegistryContext);
    const scopeOverrides = useContext(ScopeContext);
    const propsObj = (rawProps ?? {}) as Record<string, unknown>;
    const initialParsedProps = parseProps(def.props, propsObj);
    const reactiveProps = createReactivePropsProxy(def.props, propsObj);
    const emittedLog: EmittedRecord[] = [];
    let disposed = false;

    const { viewStores, envStores, cleanup: cleanupStores } = bindStores(
      def.uses,
      scopeOverrides,
      registry,
      () => disposed,
    );

    let machineInstance: MachineInstance<
      Ctx,
      keyof States & string,
      ExtractEvents<States>
    > | null = null;

    const emit = ((eventName: string, payload?: unknown) => {
      emittedLog.push({
        event: eventName,
        payload,
        timestamp: Date.now(),
      });
      const handler = propsObj[eventName];
      if (typeof handler === "function") {
        (handler as (p?: unknown) => void)(payload);
      }
    }) as ViewContext<P, Ctx, any, any, U>["emit"];

    if (def.states && def.initial !== undefined) {
      const m = machine<Ctx, States, InferOutputProps<P>, InferStores<U>>(
        {
          initial: def.initial,
          ctx: (def.ctx ?? ({} as Ctx)) as Ctx | ((p: InferOutputProps<P>) => Ctx),
          states: def.states,
        },
        {
          props: initialParsedProps,
          nav: registry?.nav,
          stores: envStores,
        },
      );
      machineInstance = m;

      const [stateSig, setStateSig] = createSignal<keyof States & string>(
        m.state,
      );
      const [ctxStore, setCtxStore] = createStore<Ctx>(clonePlain(m.ctx));
      const [canTick, setCanTick] = createSignal(0);

      const unsub = m.subscribe((snap: MachineSnapshot<Ctx, keyof States & string>) => {
        scheduleUpdate(() => {
          if (disposed) return;
          setStateSig(() => snap.state);
          setCtxStore(reconcile(snap.ctx));
          setCanTick((n) => n + 1);
        });
      });

      const unregister = registry?.registerComponent({
        name,
        snapshot: () => ({
          component: name,
          state: m.state,
          ctx: m.ctx,
          emitted: emittedLog.slice(),
        }),
        trace: () => m.trace(),
        isDisposed: () => disposed,
        send: (event, payload) => m.send(event, payload),
      });

      onCleanup(() => {
        disposed = true;
        unsub();
        cleanupStores();
        m.stop();
        unregister?.();
      });

      const viewCtx: ViewContext<
        P,
        Ctx,
        keyof States & string,
        ExtractEvents<States>,
        U
      > = {
        props: reactiveProps,
        get state() {
          return stateSig();
        },
        ctx: ctxStore,
        stores: viewStores,
        send: (event, payload) => m.send(event, payload),
        on: (event) => m.on(event),
        can: (event, payload) => {
          canTick();
          return m.can(event, payload);
        },
        emit,
      };

      return untrack(() => def.view(viewCtx));
    }

    const unregister = registry?.registerComponent({
      name,
      snapshot: () => ({
        component: name,
        state: null,
        ctx: {},
        emitted: emittedLog.slice(),
      }),
      trace: () => [],
      isDisposed: () => disposed,
      send: () => false,
    });

    onCleanup(() => {
      disposed = true;
      cleanupStores();
      unregister?.();
    });

    const statelessViewCtx: ViewContext<
      P,
      Record<string, never>,
      never,
      never,
      U
    > = {
      props: reactiveProps,
      get state(): never {
        return undefined as never;
      },
      ctx: {},
      stores: viewStores,
      send: () => false,
      on: () => () => {},
      can: () => false,
      emit,
    };

    return untrack(() =>
      (def as StatelessComponentDef<P, U>).view(statelessViewCtx),
    );
  };

  ComponentFn.displayName = name;
  return ComponentFn as PolyphComponent<P>;
}
