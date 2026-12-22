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
import { ScopeContext } from "../../primitives/control/scope";
import {
  MountRegistryContext,
  ParentComponentContext,
  type ComponentBindingsInfo,
  type EmittedRecord,
} from "../registry/registry";
import { createSignalMachineBridge } from "../store/signal-machine-bridge";
import type { UsesMap } from "../store/store";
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
    StateConfig<NoInfer<Ctx>, string, InferOutputProps<P>, InferStores<U>>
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

export function component<
  P extends PropsSchemaMap,
  U extends UsesMap,
  Ctx extends Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<NoInfer<Ctx>, string, InferOutputProps<P>, InferStores<U>>
  >,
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

let componentInstanceCounter = 0;

export function component<
  P extends PropsSchemaMap = Record<string, never>,
  U extends UsesMap = Record<string, never>,
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<NoInfer<Ctx>, string, InferOutputProps<P>, InferStores<U>>
  > = Record<string, StateConfig<Ctx, string, InferOutputProps<P>, InferStores<U>>>,
>(
  name: string,
  def: StatefulComponentDef<P, Ctx, States, U> | StatelessComponentDef<P, U>,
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
        trace: () => m.trace(),
        isDisposed: () => disposed,
        send: (event, payload) => m.send(event, payload),
      });

      onCleanup(() => {
        disposed = true;
        bridge.dispose();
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
          return bridge.state;
        },
        ctx: bridge.ctx,
        stores: viewStores,
        send: bridge.send,
        on: bridge.on,
        can: bridge.can,
        emit,
      };

      return ParentComponentContext.Provider({
        value: componentId,
        get children() {
          return untrack(() =>
            (def as StatefulComponentDef<P, Ctx, States, U>).view(viewCtx),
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

    return ParentComponentContext.Provider({
      value: componentId,
      get children() {
        return untrack(() =>
          (def as StatelessComponentDef<P, U>).view(statelessViewCtx),
        );
      },
    });
  };

  ComponentFn.displayName = name;
  return ComponentFn as PolyphComponent<P>;
}
