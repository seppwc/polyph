import type { ViewQueryResult } from "../mount/query";
import type { JSX } from "solid-js";
import type {
  EventSendArgs,
  EventsSchemaMap,
  InferEventInput,
  StateConfig,
} from "@polyph/machine";
import type {
  BoundReadEndpoint,
  ReadEndpoint,
  WriteEndpoint,
} from "@polyph/query";
import type { StoreInstance, StoresMap } from "../store/store";
import type { Connect, RefFactory } from "./connection";
import type { FormConfig, FormValues, FormView } from "./form";
import type { TasksMap, TaskStatus } from "./tasks";
import type {
  EventPayload,
  EventPropKeys,
  InferInputProps,
  InferOutputProps,
  PropsSchemaMap,
} from "./component-props";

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
    ? ViewQueryResult<D>
    : Q[K] extends BoundReadEndpoint<any, any, infer D, any, any, never, any>
      ? ViewQueryResult<D>
      : never;
};

export interface ViewContext<
  P extends PropsSchemaMap,
  Ctx extends Record<string, unknown>,
  StateName extends string,
  Events extends EventsSchemaMap = Record<string, never>,
  U extends StoresMap = Record<string, never>,
  Q extends QueriesMap<any, any> = Record<string, never>,
  TaskName extends string = never,
  FormEvent extends string = never,
> {
  readonly props: InferOutputProps<P>;
  readonly state: StateName;
  readonly ctx: Ctx;
  readonly stores: InferStores<U>;
  readonly queries: InferViewQueries<Q>;
  readonly send: <K extends keyof Events & string>(
    event: K,
    ...args: EventSendArgs<Events, K>
  ) => boolean;
  readonly can: <K extends keyof Events & string>(
    event: K,
    ...args: EventSendArgs<Events, K>
  ) => boolean;
  readonly emit: <K extends EventPropKeys<P>>(
    event: K,
    ...args: EventPayload<P, K> extends undefined
      ? [payload?: undefined]
      : [payload: EventPayload<P, K>]
  ) => void;
  /** Status of each of the component's `tasks`. */
  readonly tasks: { readonly [K in TaskName]: TaskStatus };
  /** Props and state of the component's `form`. */
  readonly form: [FormEvent] extends [never]
    ? undefined
    : FormEvent extends keyof Events
      ? FormView<FormValues<InferEventInput<Events[FormEvent]>>>
      : never;
  /** Names an element for `connect`: `<canvas ref={ref("chart")} />`. */
  readonly ref: RefFactory;
}

export type ExampleEndpoint =
  | ReadEndpoint<any, any, any>
  | WriteEndpoint<any, any, any>;

export type ExampleMockValue<TArgs = any, TData = any> =
  | TData
  | ((args: TArgs) => TData | Promise<TData>);

/** A mocked endpoint, made by `mock(endpoint, value)`. */
export interface ExampleMock {
  readonly endpoint: ExampleEndpoint;
  readonly value: ExampleMockValue;
}

export type ExampleMocks =
  | ReadonlyArray<ExampleMock>
  | ReadonlyMap<ExampleEndpoint, ExampleMockValue>;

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

export type ExampleSendStep<Events extends EventsSchemaMap = EventsSchemaMap> =
  string extends keyof Events
    ? { readonly send: string; readonly payload?: unknown }
    : {
        [K in keyof Events & string]: [InferEventInput<Events[K]>] extends [
          undefined,
        ]
          ? { readonly send: K; readonly payload?: undefined }
          : undefined extends InferEventInput<Events[K]>
            ? { readonly send: K; readonly payload?: InferEventInput<Events[K]> }
            : { readonly send: K; readonly payload: InferEventInput<Events[K]> };
      }[keyof Events & string];

export type ExampleStep<Events extends EventsSchemaMap = EventsSchemaMap> =
  | ExampleSendStep<Events>
  | { readonly click: A11yExpectation | string }
  | { readonly input: A11yExpectation | string; readonly value: string };

export interface ComponentExample<
  P extends PropsSchemaMap = PropsSchemaMap,
  Events extends EventsSchemaMap = EventsSchemaMap,
> {
  readonly name?: string;
  readonly props?: InferInputProps<P>;
  readonly stores?: ReadonlyArray<StoreInstance<any, any, any>>;
  readonly mocks?: ExampleMocks;
  readonly steps?: ReadonlyArray<ExampleStep<Events>>;
  readonly expect: ExampleExpect;
}

export interface ComponentContract<Snap = any> {
  readonly never?: ReadonlyArray<(snap: Snap) => boolean>;
}

export interface StatefulComponentDef<
  P extends PropsSchemaMap,
  Ctx extends Record<string, unknown>,
  StateName extends string,
  U extends StoresMap = Record<string, never>,
  Q extends QueriesMap<InferOutputProps<P>, NoInfer<Ctx>> = Record<
    string,
    never
  >,
  Events extends EventsSchemaMap = Record<string, never>,
  TaskName extends string = never,
  FormEvent extends keyof Events & string = never,
> {
  readonly props?: P;
  readonly stores?: U;
  readonly queries?: Q;
  readonly events?: Events;
  readonly initial: NoInfer<StateName>;
  readonly ctx?: Ctx | ((props: InferOutputProps<P>) => Ctx);
  readonly states: Record<
    StateName,
    StateConfig<
      NoInfer<Ctx>,
      NoInfer<StateName>,
      InferOutputProps<P>,
      InferStores<U>,
      NoInfer<Events>
    >
  >;
  /** Requests that run beside the current state, each started by its event. */
  readonly tasks?: TasksMap<
    NoInfer<Events>,
    TaskName,
    InferOutputProps<P>,
    NoInfer<Ctx>
  >;
  /** Collects and validates what the user types, then sends an event. */
  readonly form?: FormConfig<
    NoInfer<Events>,
    FormEvent,
    InferOutputProps<P>,
    NoInfer<StateName>
  >;
  readonly view: (
    vc: ViewContext<
      P,
      Ctx,
      StateName,
      Events,
      U,
      Q,
      TaskName,
      FormEvent
    >,
  ) => JSX.Element;
  /**
   * Runs once `view` is on the page, to link it to things outside Polyph:
   * DOM libraries, timers, sockets, focus. Must return a function that undoes it.
   */
  readonly connect?: Connect<
    ViewContext<
      P,
      NoInfer<Ctx>,
      NoInfer<StateName>,
      NoInfer<Events>,
      U,
      Q,
      NoInfer<TaskName>,
      NoInfer<FormEvent>
    >
  >;
  readonly examples?: ReadonlyArray<ComponentExample<P, NoInfer<Events>>>;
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
  readonly events?: undefined;
  readonly initial?: undefined;
  readonly ctx?: undefined;
  readonly states?: undefined;
  readonly tasks?: undefined;
  readonly form?: undefined;
  readonly view: (
    vc: ViewContext<P, Record<string, never>, never, Record<string, never>, U, Q>,
  ) => JSX.Element;
  /**
   * Runs once `view` is on the page, to link it to things outside Polyph.
   * Must return a function that undoes it.
   */
  readonly connect?: Connect<
    ViewContext<P, Record<string, never>, never, Record<string, never>, U, Q>
  >;
  readonly examples?: ReadonlyArray<ComponentExample<P, Record<string, never>>>;
  readonly contract?: ComponentContract;
}

export type PolyphComponent<
  P extends PropsSchemaMap = PropsSchemaMap,
  Events extends EventsSchemaMap = EventsSchemaMap,
> = ((
  props: InferInputProps<P>,
) => JSX.Element) & {
  readonly displayName: string;
  readonly examples?: ReadonlyArray<ComponentExample<P, Events>>;
  readonly contract?: ComponentContract;
  readonly events?: Readonly<Events>;
  readonly stateNames?: ReadonlyArray<string>;
  readonly stateEvents?: ReadonlyArray<string>;
};
