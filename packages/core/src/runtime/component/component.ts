import { onCleanup, untrack, useContext, type JSX } from "solid-js";
import type { EventsSchemaMap, StateConfig } from "@polyph/machine";
import { getDefaultQueryCache } from "@polyph/query";
import {
  MountRegistryContext,
  ParentComponentContext,
} from "../registry/registry";
import { ScopeContext } from "../registry/scope-context";
import type { StoresMap } from "../store/store";
import {
  createMachineBehavior,
  STATELESS_BEHAVIOR,
} from "./component-behavior";
import type {
  ComponentContract,
  ComponentExample,
  InferStores,
  PolyphComponent,
  QueriesMap,
  StatefulComponentDef,
  StatelessComponentDef,
} from "./component-definition";
import {
  createReactivePropsProxy,
  parseProps,
  type InferInputProps,
  type InferOutputProps,
  type PropsSchemaMap,
} from "./component-props";
import { EmitLog } from "./emit-log";
import { createEndpointRunner } from "./endpoint-runner";
import { bindQueries } from "./query-binder";
import { bindStores } from "./store-binding";

let componentInstanceCounter = 0;

export function component<
  P extends PropsSchemaMap,
  U extends StoresMap,
  Q extends QueriesMap<InferOutputProps<P>, NoInfer<Ctx>>,
  Ctx extends Record<string, unknown>,
  Events extends EventsSchemaMap = Record<string, never>,
  States extends Record<
    string,
    StateConfig<
      NoInfer<Ctx>,
      string,
      InferOutputProps<P>,
      InferStores<U>,
      NoInfer<Events>
    >
  > = Record<
    string,
    StateConfig<
      NoInfer<Ctx>,
      string,
      InferOutputProps<P>,
      InferStores<U>,
      NoInfer<Events>
    >
  >,
>(
  name: string,
  def: StatefulComponentDef<P, Ctx, States, U, Q, Events>,
): PolyphComponent<P, Events>;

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
): PolyphComponent<P, Record<string, never>>;

export function component<
  P extends PropsSchemaMap = Record<string, never>,
  U extends StoresMap = Record<string, never>,
  Q extends QueriesMap<any, any> = Record<string, never>,
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  Events extends EventsSchemaMap = Record<string, never>,
  States extends Record<
    string,
    StateConfig<
      NoInfer<Ctx>,
      string,
      InferOutputProps<P>,
      InferStores<U>,
      NoInfer<Events>
    >
  > = Record<
    string,
    StateConfig<
      Ctx,
      string,
      InferOutputProps<P>,
      InferStores<U>,
      Events
    >
  >,
>(
  name: string,
  def:
    | StatefulComponentDef<P, Ctx, States, U, Q, Events>
    | StatelessComponentDef<P, U, Q>,
): PolyphComponent<P, Events> {
  const ComponentFn = (rawProps: InferInputProps<P>): JSX.Element => {
    const registry = useContext(MountRegistryContext);
    const parentId = useContext(ParentComponentContext);
    const scopeOverrides = useContext(ScopeContext);
    componentInstanceCounter += 1;
    const componentId = `${name}#${componentInstanceCounter}`;
    const propsObj = (rawProps ?? {}) as Record<string, unknown>;
    parseProps(def.props, propsObj);
    const reactiveProps = createReactivePropsProxy(def.props, propsObj);
    const emitLog = new EmitLog(propsObj);
    let disposed = false;
    const isDisposed = () => disposed;
    const getCache = () => registry?.queryCache ?? getDefaultQueryCache();

    const { viewStores, envStores, cleanup: cleanupStores } = bindStores(
      def.stores,
      scopeOverrides,
      registry,
    );

    const behavior =
      def.states && def.initial !== undefined
        ? createMachineBehavior(
            {
              initial: def.initial,
              ctx: def.ctx ?? {},
              events: def.events,
              states: def.states,
            },
            {
              props: reactiveProps,
              nav: registry?.nav,
              stores: envStores,
              runEndpoint: createEndpointRunner(getCache),
            },
            isDisposed,
          )
        : STATELESS_BEHAVIOR;

    const { viewQueries, cleanup: cleanupQueries } = bindQueries(
      def.queries as Q | undefined,
      () => ({ props: reactiveProps, ctx: behavior.view.ctx }),
      getCache,
      isDisposed,
    );

    const unregister = registry?.registerComponent({
      id: componentId,
      parentId,
      name,
      snapshot: () => ({
        component: name,
        ...behavior.snapshot(),
        emitted: emitLog.entries(),
      }),
      bindings: () => ({
        stores: Object.fromEntries(
          Object.entries(viewStores as StoresMap).map(([alias, bound]) => [
            alias,
            { store: bound.name, state: bound.state },
          ]),
        ),
        props: Object.keys(def.props ?? {}),
        states: Object.keys(def.states ?? {}),
      }),
      contract: def.contract,
      trace: behavior.trace,
      isDisposed,
      send: behavior.send,
    });

    onCleanup(() => {
      disposed = true;
      cleanupQueries();
      cleanupStores();
      behavior.dispose();
      unregister?.();
    });

    const viewContext = {
      props: reactiveProps,
      get state() {
        return behavior.view.state;
      },
      ctx: behavior.view.ctx,
      stores: viewStores,
      queries: viewQueries,
      send: behavior.view.send,
      can: behavior.view.can,
      emit: emitLog.emit,
    };

    return ParentComponentContext.Provider({
      value: componentId,
      get children() {
        return untrack(() =>
          (def.view as (view: typeof viewContext) => JSX.Element)(viewContext),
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
    (
      ComponentFn as { examples?: ReadonlyArray<ComponentExample<P, Events>> }
    ).examples = def.examples as ReadonlyArray<ComponentExample<P, Events>>;
  }
  if (def.contract !== undefined) {
    (ComponentFn as { contract?: ComponentContract }).contract = def.contract;
  }
  if (def.events !== undefined) {
    (ComponentFn as { events?: Readonly<Events> }).events = def.events;
  }
  if (stateEventSet.size > 0) {
    (ComponentFn as { stateEvents?: ReadonlyArray<string> }).stateEvents = Array.from(stateEventSet);
  }
  return ComponentFn as PolyphComponent<P, Events>;
}
