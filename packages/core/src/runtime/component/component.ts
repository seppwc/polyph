import {
  onCleanup,
  untrack,
  useContext,
  type JSX,
} from "solid-js";
import {
  machine,
  type StateConfig,
} from "@polyph/machine";
import {
  getDefaultQueryCache,
  type BoundReadEndpoint,
  type QueryResult,
  type ReadEndpoint,
  type WriteEndpoint,
} from "@polyph/query";
import { ScopeContext } from "../../primitives/control/scope";
import { createReactiveBoundQuery } from "../mount/query";
import {
  MountRegistryContext,
  ParentComponentContext,
  type ComponentBindingsInfo,
  type EmittedRecord,
} from "../registry/registry";
import { createSignalMachineBridge } from "../store/signal-machine-bridge";
import type { StoreInstance, StoresMap } from "../store/store";
import {
  createReactivePropsProxy,
  parseProps,
  type EventPayload,
  type EventPropKeys,
  type InferInputProps,
  type InferOutputProps,
  type PropsSchemaMap,
} from "./component-props";
import { bindStores } from "./store-binding";

type ExtractEvents<States> = {
  [S in keyof States]: States[S] extends { on?: infer On }
    ? On extends Record<string, unknown>
      ? keyof On & string
      : never
    : never;
}[keyof States];

export type InferStores<S extends StoresMap> = {
  readonly [K in keyof S]: S[K];
};

export type QueryEntry<TProps = any, TCtx = any> =
  | ReadEndpoint<undefined, undefined, any>
  | BoundReadEndpoint<any, any, any, TProps, TCtx, never, any>;

export type QueriesMap<TProps = any, TCtx = any> = Record<
  string,
  QueryEntry<TProps, TCtx>
>;

export type InferViewQueries<Q extends QueriesMap<any, any>> = {
  readonly [K in keyof Q]: Q[K] extends ReadEndpoint<any, any, infer D>
    ? QueryResult<D>
    : Q[K] extends BoundReadEndpoint<any, any, infer D, any, any, any, any>
      ? QueryResult<D>
      : never;
};

export interface ViewContext<
  P extends PropsSchemaMap,
  Ctx extends Record<string, unknown>,
  StateName extends string,
  EventName extends string,
  U extends StoresMap = Record<string, never>,
  Q extends QueriesMap<any, any> = Record<string, never>,
> {
  readonly props: InferOutputProps<P>;
  readonly state: StateName;
  readonly ctx: Ctx;
  readonly stores: InferStores<U>;
  readonly queries: InferViewQueries<Q>;
  readonly send: (event: EventName | (string & {}), payload?: unknown) => boolean;
  readonly can: (event: EventName | (string & {}), payload?: unknown) => boolean;
  readonly emit: <K extends EventPropKeys<P>>(
    event: K,
    ...args: EventPayload<P, K> extends undefined
      ? [payload?: undefined]
      : [payload: EventPayload<P, K>]
  ) => void;
}

export type ExampleEndpoint =
  | ReadEndpoint<any, any, any>
  | WriteEndpoint<any, any, any>;

export type ExampleMockValue<TArgs = any, TData = any> =
  | TData
  | ((args: TArgs) => TData | Promise<TData>);

export type ExampleMocks = ReadonlyMap<ExampleEndpoint, ExampleMockValue>;

export interface A11yExpectation {
  readonly role?: string;
  readonly name?: string | RegExp;
  readonly disabled?: boolean;
  readonly checked?: boolean | "mixed";
  readonly expanded?: boolean;
  readonly selected?: boolean;
  readonly pressed?: boolean | "mixed";
  readonly required?: boolean;
  readonly invalid?: boolean;
  readonly level?: number;
  readonly exists?: boolean;
  readonly count?: number;
}

export interface EmittedExpectation {
  readonly event: string;
  readonly payload?: unknown;
}

export interface ExampleExpect {
  readonly state?: string | null;
  readonly ctx?: Record<string, unknown>;
  readonly emitted?: ReadonlyArray<EmittedExpectation>;
  readonly a11y?: ReadonlyArray<A11yExpectation>;
}

export type ExampleStep =
  | { readonly send: string; readonly payload?: unknown }
  | { readonly click: A11yExpectation | string }
  | { readonly input: A11yExpectation | string; readonly value: string };

export interface ComponentExample<P extends PropsSchemaMap = PropsSchemaMap> {
  readonly name?: string;
  readonly props?: InferInputProps<P>;
  readonly stores?: ReadonlyArray<StoreInstance<any, any, any>>;
  readonly mocks?: ExampleMocks;
  readonly steps?: ReadonlyArray<ExampleStep>;
  readonly expect: ExampleExpect;
}

export interface ComponentContract<Snap = any> {
  readonly never?: ReadonlyArray<(snap: Snap) => boolean>;
}

export interface StatefulComponentDef<
  P extends PropsSchemaMap,
  Ctx extends Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<
      NoInfer<Ctx>,
      string,
      InferOutputProps<P>,
      InferStores<U>
    >
  >,
  U extends StoresMap = Record<string, never>,
  Q extends QueriesMap<InferOutputProps<P>, NoInfer<Ctx>> = Record<
    string,
    never
  >,
> {
  readonly props?: P;
  readonly stores?: U;
  readonly queries?: Q;
  readonly initial: keyof States & string;
  readonly ctx?: Ctx | ((props: InferOutputProps<P>) => Ctx);
  readonly states: States;
  readonly view: (
    vc: ViewContext<
      P,
      Ctx,
      keyof States & string,
      ExtractEvents<States>,
      U,
      Q
    >,
  ) => JSX.Element;
  readonly examples?: ReadonlyArray<ComponentExample<P>>;
  readonly contract?: ComponentContract;
}

export interface StatelessComponentDef<
  P extends PropsSchemaMap,
  U extends StoresMap = Record<string, never>,
  Q extends QueriesMap<InferOutputProps<P>, Record<string, never>> = Record<
    string,
    never
  >,
> {
  readonly props?: P;
  readonly stores?: U;
  readonly queries?: Q;
  readonly initial?: undefined;
  readonly ctx?: undefined;
  readonly states?: undefined;
  readonly view: (
    vc: ViewContext<P, Record<string, never>, never, never, U, Q>,
  ) => JSX.Element;
  readonly examples?: ReadonlyArray<ComponentExample<P>>;
  readonly contract?: ComponentContract;
}

export type PolyphComponent<P extends PropsSchemaMap = PropsSchemaMap> = ((
  props: InferInputProps<P>,
) => JSX.Element) & {
  readonly displayName: string;
  readonly examples?: ReadonlyArray<ComponentExample<P>>;
  readonly contract?: ComponentContract;
  readonly stateEvents?: ReadonlyArray<string>;
};

export function component<
  P extends PropsSchemaMap,
  U extends StoresMap,
  Q extends QueriesMap<InferOutputProps<P>, NoInfer<Ctx>>,
  Ctx extends Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<
      NoInfer<Ctx>,
      string,
      InferOutputProps<P>,
      InferStores<U>
    >
  >,
>(
  name: string,
  def: StatefulComponentDef<P, Ctx, States, U, Q>,
): PolyphComponent<P>;

export function component<
  P extends PropsSchemaMap = Record<string, never>,
  U extends StoresMap = Record<string, never>,
  Q extends QueriesMap<InferOutputProps<P>, Record<string, never>> = Record<
    string,
    never
  >,
>(
  name: string,
  def: StatelessComponentDef<P, U, Q>,
): PolyphComponent<P>;

let componentInstanceCounter = 0;

export function component<
  P extends PropsSchemaMap = Record<string, never>,
  U extends StoresMap = Record<string, never>,
  Q extends QueriesMap<any, any> = Record<string, never>,
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<
      NoInfer<Ctx>,
      string,
      InferOutputProps<P>,
      InferStores<U>
    >
  > = Record<
    string,
    StateConfig<
      Ctx,
      string,
      InferOutputProps<P>,
      InferStores<U>
    >
  >,
>(
  name: string,
  def: StatefulComponentDef<P, Ctx, States, U, Q> | StatelessComponentDef<P, U, Q>,
): PolyphComponent<P> {
  const ComponentFn = (rawProps: InferInputProps<P>): JSX.Element => {
    const registry = useContext(MountRegistryContext);
    const parentId = useContext(ParentComponentContext);
    const scopeOverrides = useContext(ScopeContext);
    componentInstanceCounter += 1;
    const componentId = `${name}#${componentInstanceCounter}`;
    const propsObj = (rawProps ?? {}) as Record<string, unknown>;
    parseProps(def.props, propsObj);
    const reactiveProps = createReactivePropsProxy(def.props, propsObj);
    const emittedLog: EmittedRecord[] = [];
    let disposed = false;

    const getCache = () => registry?.queryCache ?? getDefaultQueryCache();

    const { viewStores, envStores, cleanup: cleanupStores } = bindStores(
      def.stores,
      scopeOverrides,
      registry,
      () => disposed,
    );

    const bindDeclaredQueries = (getCtx: () => Record<string, unknown>) => {
      const viewQueries: Record<string, QueryResult<any>> = {};
      const boundQueryDisposers: Array<() => void> = [];
      const declaredQueries = def.queries;
      if (declaredQueries) {
        for (const [alias, entry] of Object.entries(declaredQueries)) {
          const bound = createReactiveBoundQuery(
            entry as any,
            () => ({
              props: reactiveProps,
              ctx: getCtx(),
              event: undefined as never,
            }),
            getCache,
            () => disposed,
          );
          viewQueries[alias] = bound.result;
          boundQueryDisposers.push(bound.dispose);
        }
      }
      const cleanupQueries = () => {
        for (const dispose of boundQueryDisposers) {
          dispose();
        }
      };
      return {
        viewQueries: viewQueries as InferViewQueries<Q>,
        cleanupQueries,
      };
    };

    const getBindings = (): ComponentBindingsInfo => {
      const storeBindings: Record<string, { store: string; state: string }> = {};
      if (def.stores) {
        for (const alias of Object.keys(def.stores)) {
          const bound = (viewStores as Record<string, { name: string; state: string }>)[alias];
          if (bound) {
            storeBindings[alias] = { store: bound.name, state: bound.state };
          }
        }
      }
      return {
        stores: storeBindings,
        props: def.props ? Object.keys(def.props) : [],
        states: def.states ? Object.keys(def.states) : [],
      };
    };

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
      const m = machine<
        Ctx,
        States,
        InferOutputProps<P>,
        InferStores<U>
      >(
        {
          initial: def.initial,
          ctx: (def.ctx ?? ({} as Ctx)) as Ctx | ((p: InferOutputProps<P>) => Ctx),
          states: def.states,
        },
        {
          props: reactiveProps,
          nav: registry?.nav,
          stores: envStores,
          runEndpoint: (target, source) => {
            const cache = getCache();
            if (target.kind === "bound-read" || target.kind === "bound-write") {
              const args = target.select({
                props: reactiveProps,
                ctx: source.ctx,
                event: source.event,
              });
              if (args === null) {
                return {
                  promise: Promise.reject(
                    new Error("POLYPH512: null is not allowed in invoke.run."),
                  ),
                };
              }
              if (target.endpoint.kind === "read") {
                const ep = target.endpoint as ReadEndpoint<any, any, any>;
                return {
                  promise: cache.fetchQuery(ep, args),
                  cancel: () => {
                    void cache.cancelQueries(ep, args);
                  },
                };
              }
              const writeEp = target.endpoint as WriteEndpoint<any, any, any>;
              return {
                promise: writeEp.run(args, { cache }),
              };
            }
            if (target.kind === "read") {
              const ep = target as ReadEndpoint<any, any, any>;
              return {
                promise: cache.fetchQuery(ep, undefined),
                cancel: () => {
                  void cache.cancelQueries(ep, undefined);
                },
              };
            }
            const writeEp = target as WriteEndpoint<any, any, any>;
            return {
              promise: writeEp.run(undefined, { cache }),
            };
          },
        },
      );
      const bridge = createSignalMachineBridge<
        Ctx,
        keyof States & string,
        ExtractEvents<States>
      >(m, () => disposed);

      const { viewQueries, cleanupQueries } = bindDeclaredQueries(
        () => bridge.ctx,
      );

      const unregister = registry?.registerComponent({
        id: componentId,
        parentId,
        name,
        snapshot: () => ({
          component: name,
          state: m.state,
          ctx: m.ctx,
          emitted: emittedLog.slice(),
        }),
        bindings: getBindings,
        contract: def.contract,
        trace: () => m.trace(),
        isDisposed: () => disposed,
        send: (event, payload) => m.send(event, payload),
      });

      onCleanup(() => {
        disposed = true;
        bridge.dispose();
        cleanupQueries();
        cleanupStores();
        m.stop();
        unregister?.();
      });

      const viewCtx: ViewContext<
        P,
        Ctx,
        keyof States & string,
        ExtractEvents<States>,
        U,
        Q
      > = {
        props: reactiveProps,
        get state() {
          return bridge.state;
        },
        ctx: bridge.ctx,
        stores: viewStores,
        queries: viewQueries,
        send: bridge.send,
        can: bridge.can,
        emit,
      };

      return ParentComponentContext.Provider({
        value: componentId,
        get children() {
          return untrack(() =>
            (def as StatefulComponentDef<P, Ctx, States, U, Q>).view(viewCtx),
          );
        },
      });
    }

    const { viewQueries, cleanupQueries } = bindDeclaredQueries(() => ({}));

    const unregister = registry?.registerComponent({
      id: componentId,
      parentId,
      name,
      snapshot: () => ({
        component: name,
        state: null,
        ctx: {},
        emitted: emittedLog.slice(),
      }),
      bindings: getBindings,
      contract: def.contract,
      trace: () => [],
      isDisposed: () => disposed,
      send: () => false,
    });

    onCleanup(() => {
      disposed = true;
      cleanupQueries();
      cleanupStores();
      unregister?.();
    });

    const statelessViewCtx: ViewContext<
      P,
      Record<string, never>,
      never,
      never,
      U,
      Q
    > = {
      props: reactiveProps,
      get state(): never {
        return undefined as never;
      },
      ctx: {},
      stores: viewStores,
      queries: viewQueries,
      send: () => false,
      can: () => false,
      emit,
    };

    return ParentComponentContext.Provider({
      value: componentId,
      get children() {
        return untrack(() =>
          (def as StatelessComponentDef<P, U, Q>).view(statelessViewCtx),
        );
      },
    });
  };

  const stateEventSet = new Set<string>();
  if (def.states) {
    for (const stateConfig of Object.values(def.states)) {
      if (stateConfig && typeof stateConfig === "object" && "on" in stateConfig && stateConfig.on) {
        for (const ev of Object.keys(stateConfig.on)) {
          stateEventSet.add(ev);
        }
      }
    }
  }

  ComponentFn.displayName = name;
  if (def.examples !== undefined) {
    (ComponentFn as { examples?: ReadonlyArray<ComponentExample<P>> }).examples = def.examples;
  }
  if (def.contract !== undefined) {
    (ComponentFn as { contract?: ComponentContract }).contract = def.contract;
  }
  if (stateEventSet.size > 0) {
    (ComponentFn as { stateEvents?: ReadonlyArray<string> }).stateEvents = Array.from(stateEventSet);
  }
  return ComponentFn as PolyphComponent<P>;
}
