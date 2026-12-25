import { onCleanup, untrack, useContext, type JSX } from "solid-js";
import type { EventsSchemaMap } from "@polyph/machine";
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
  withTasks,
} from "./component-behavior";
import type {
  ComponentContract,
  ComponentExample,
  InferStores,
  PolyphComponent,
  QueriesMap,
  StatefulComponentDef,
  StatelessComponentDef,
  ViewContext,
} from "./component-definition";
import {
  createReactivePropsProxy,
  parseProps,
  type InferInputProps,
  type InferOutputProps,
  type PropsSchemaMap,
} from "./component-props";
import { Connection, type Connect } from "./connection";
import { EmitLog } from "./emit-log";
import { createEndpointRunner } from "./endpoint-runner";
import { createFormView, FormController, type AnyFormConfig } from "./form";
import { bindQueries } from "./query-binder";
import { bindStores } from "./store-binding";
import { TaskRunner } from "./tasks";

type AnyViewContext = Record<keyof ViewContext<any, any, any>, any>;

let componentInstanceCounter = 0;

export function component<
  P extends PropsSchemaMap,
  U extends StoresMap,
  Q extends QueriesMap<InferOutputProps<P>, NoInfer<Ctx>>,
  Ctx extends Record<string, unknown>,
  Events extends EventsSchemaMap = Record<string, never>,
  StateName extends string = string,
  TaskName extends string = never,
  FormEvent extends keyof Events & string = never,
>(
  name: string,
  def: StatefulComponentDef<P, Ctx, StateName, U, Q, Events, TaskName, FormEvent>,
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
  StateName extends string = string,
  TaskName extends string = never,
  FormEvent extends keyof Events & string = never,
>(
  name: string,
  def:
    | StatefulComponentDef<P, Ctx, StateName, U, Q, Events, TaskName, FormEvent>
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

    const machineBehavior =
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
    const tasks =
      def.tasks &&
      new TaskRunner(
        def.tasks,
        def.events ?? {},
        () => ({ props: reactiveProps, ctx: machineBehavior.snapshot().ctx }),
        getCache,
        isDisposed,
      );
    const behavior = tasks ? withTasks(machineBehavior, tasks) : machineBehavior;

    const form =
      def.form &&
      FormController.create(
        def.form as AnyFormConfig,
        def.events ?? {},
        reactiveProps,
        behavior.send,
      );
    const resetOn = def.form?.resetOn;
    if (form && resetOn !== undefined) {
      behavior.onStateChange((state) => {
        if (state === resetOn) form.reset();
      });
    }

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
        ...(tasks ? { tasks: tasks.snapshot() } : {}),
        ...(form ? { form: form.snapshot() } : {}),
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

    const connection = new Connection(name);
    const viewContext: AnyViewContext = {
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
      tasks: tasks?.view ?? {},
      form: form && createFormView(form),
      ref: connection.ref,
    };
    if (def.connect) {
      connection.openOnMount(
        def.connect as Connect<AnyViewContext>,
        viewContext,
      );
    }

    return ParentComponentContext.Provider({
      value: componentId,
      get children() {
        return untrack(() =>
          (def.view as (view: AnyViewContext) => JSX.Element)(viewContext),
        );
      },
    });
  };

  const stateEvents = new Set(Object.keys(def.tasks ?? {}));
  for (const { on } of Object.values<{ readonly on?: object }>(
    def.states ?? {},
  )) {
    for (const event of Object.keys(on ?? {})) stateEvents.add(event);
  }

  ComponentFn.displayName = name;
  if (def.states !== undefined) {
    (ComponentFn as { stateNames?: ReadonlyArray<string> }).stateNames =
      Object.keys(def.states);
  }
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
  if (stateEvents.size > 0) {
    (ComponentFn as { stateEvents?: ReadonlyArray<string> }).stateEvents = Array.from(stateEvents);
  }
  return ComponentFn as PolyphComponent<P, Events>;
}
