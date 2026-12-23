import {
  onCleanup,
  untrack,
  useContext,
  type JSX,
} from "solid-js";
import {
  machine,
  type MachineInstance,
  type StateConfig,
} from "@polyph/machine";
import type { QueryResult, ReadEndpoint, WriteEndpoint } from "@polyph/query";
import { ScopeContext } from "../../primitives/control/scope";
import { createBoundQuery } from "../mount/query";
import {
  MountRegistryContext,
  ParentComponentContext,
  type ComponentBindingsInfo,
  type EmittedRecord,
} from "../registry/registry";
import { createSignalMachineBridge } from "../store/signal-machine-bridge";
import type { StoreInstance, UsesMap } from "../store/store";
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

export type InferStores<U extends UsesMap> = {
  readonly [K in keyof U]: U[K];
};

export type QueriesMap = Record<
  string,
  ReadEndpoint<any, any, any> | WriteEndpoint<any, any, any>
>;

export type InferEnvQueries<Q extends QueriesMap> = {
  readonly [K in keyof Q]: Q[K] extends ReadEndpoint<infer A, any, infer D>
    ? (args: A) => Promise<D>
    : Q[K] extends WriteEndpoint<infer A, any, infer D>
      ? (args: A) => Promise<D>
      : never;
};

export type InferViewQueries<Q extends QueriesMap> = {
  readonly [K in keyof Q]: Q[K] extends ReadEndpoint<any, any, infer D>
    ? QueryResult<D>
    : never;
};

export interface ViewContext<
  P extends PropsSchemaMap,
  Ctx extends Record<string, unknown>,
  StateName extends string,
  EventName extends string,
  U extends UsesMap = Record<string, never>,
  Q extends QueriesMap = Record<string, never>,
> {
  readonly props: InferOutputProps<P>;
  readonly state: StateName;
  readonly ctx: Ctx;
  readonly stores: InferStores<U>;
  readonly queries: InferViewQueries<Q>;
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
      InferStores<U>,
      InferEnvQueries<Q>
    >
  >,
  U extends UsesMap = Record<string, never>,
  Q extends QueriesMap = Record<string, never>,
> {
  readonly props?: P;
  readonly uses?: U;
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
  U extends UsesMap,
  Q extends QueriesMap,
  Ctx extends Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<
      NoInfer<Ctx>,
      string,
      InferOutputProps<P>,
      InferStores<U>,
      InferEnvQueries<Q>
    >
  >,
>(
  name: string,
  def: StatefulComponentDef<P, Ctx, States, U, Q>,
): PolyphComponent<P>;

export function component<
  P extends PropsSchemaMap = Record<string, never>,
  U extends UsesMap = Record<string, never>,
>(
  name: string,
  def: StatelessComponentDef<P, U>,
): PolyphComponent<P>;

let componentInstanceCounter = 0;

export function component<
  P extends PropsSchemaMap = Record<string, never>,
  U extends UsesMap = Record<string, never>,
  Q extends QueriesMap = Record<string, never>,
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<
      NoInfer<Ctx>,
      string,
      InferOutputProps<P>,
      InferStores<U>,
      InferEnvQueries<Q>
    >
  > = Record<
    string,
    StateConfig<
      Ctx,
      string,
      InferOutputProps<P>,
      InferStores<U>,
      InferEnvQueries<Q>
    >
  >,
>(
  name: string,
  def: StatefulComponentDef<P, Ctx, States, U, Q> | StatelessComponentDef<P, U>,
): PolyphComponent<P> {
  const ComponentFn = (rawProps: InferInputProps<P>): JSX.Element => {
    const registry = useContext(MountRegistryContext);
    const parentId = useContext(ParentComponentContext);
    const scopeOverrides = useContext(ScopeContext);
    componentInstanceCounter += 1;
    const componentId = `${name}#${componentInstanceCounter}`;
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

    const envQueries: Record<string, (args: any) => Promise<any>> = {};
    const viewQueries: Record<string, QueryResult<any>> = {};
    const boundQueryDisposers: Array<() => void> = [];
    const declaredQueries = (def as StatefulComponentDef<P, Ctx, States, U, Q>)
      .queries;
    if (declaredQueries) {
      for (const [alias, endpoint] of Object.entries(declaredQueries)) {
        if (endpoint.kind === "read") {
          const bound = createBoundQuery(endpoint, () => disposed);
          envQueries[alias] = bound.trigger;
          viewQueries[alias] = bound.result;
          boundQueryDisposers.push(bound.dispose);
        } else {
          envQueries[alias] = (args: unknown) => endpoint.run(args);
        }
      }
    }
    const cleanupQueries = () => {
      for (const dispose of boundQueryDisposers) {
        dispose();
      }
    };

    const getBindings = (): ComponentBindingsInfo => {
      const storeBindings: Record<string, { store: string; state: string }> = {};
      if (def.uses) {
        for (const alias of Object.keys(def.uses)) {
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
      const m = machine<
        Ctx,
        States,
        InferOutputProps<P>,
        InferStores<U>,
        InferEnvQueries<Q>
      >(
        {
          initial: def.initial,
          ctx: (def.ctx ?? ({} as Ctx)) as Ctx | ((p: InferOutputProps<P>) => Ctx),
          states: def.states,
        },
        {
          props: initialParsedProps,
          nav: registry?.nav,
          stores: envStores,
          queries: envQueries as InferEnvQueries<Q>,
        },
      );
      machineInstance = m;

      const bridge = createSignalMachineBridge<
        Ctx,
        keyof States & string,
        ExtractEvents<States>
      >(m, () => disposed);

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
        queries: viewQueries as InferViewQueries<Q>,
        send: bridge.send,
        on: bridge.on,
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
      U
    > = {
      props: reactiveProps,
      get state(): never {
        return undefined as never;
      },
      ctx: {},
      stores: viewStores,
      queries: {} as InferViewQueries<Record<string, never>>,
      send: () => false,
      on: () => () => {},
      can: () => false,
      emit,
    };

    return ParentComponentContext.Provider({
      value: componentId,
      get children() {
        return untrack(() =>
          (def as StatelessComponentDef<P, U>).view(statelessViewCtx),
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
