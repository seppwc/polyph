import type { AnyStandardSchema, StandardSchemaV1 } from "@polyph/schema";
import type { TraceEvent } from "../trace/trace-log";

export type EventPayloadSchema = AnyStandardSchema | null;
export type EventsSchemaMap = Record<string, EventPayloadSchema>;

export type InferEventInput<S extends EventPayloadSchema> =
  S extends null
    ? undefined
    : S extends AnyStandardSchema
      ? StandardSchemaV1.InferInput<S>
      : never;

export type InferEventOutput<S extends EventPayloadSchema> =
  S extends null
    ? undefined
    : S extends AnyStandardSchema
      ? StandardSchemaV1.InferOutput<S>
      : never;

export type EventSendArgs<
  E extends EventsSchemaMap,
  K extends keyof E & string,
> = [InferEventInput<E[K]>] extends [undefined]
  ? []
  : undefined extends InferEventInput<E[K]>
    ? [payload?: InferEventInput<E[K]>]
    : [payload: InferEventInput<E[K]>];

export type AllEventsPayload<Events extends EventsSchemaMap> =
  keyof Events extends never
    ? undefined
    : string extends keyof Events
      ? any
      : InferEventOutput<Events[keyof Events]>;

export interface MachineNav {
  go(routeRef: unknown): void;
}

export interface MachineEnv<
  Props = Record<string, unknown>,
  EventPayload = any,
  ErrorValue = Error | undefined,
  Stores = Record<string, any>,
> {
  readonly props: Props;
  readonly event: EventPayload;
  readonly error: ErrorValue;
  readonly stores: Stores;
}

export type NonNullInvokeArgs =
  | string
  | number
  | boolean
  | bigint
  | symbol
  | object
  | undefined;

export interface InvokeBareEndpoint<Result = any> {
  readonly kind: "read" | "write";
  readonly args?: undefined;
  run(): Promise<Result>;
}

export interface InvokeBoundEndpoint<
  Props = any,
  Ctx = any,
  Event = any,
  Result = any,
  TArgs extends NonNullInvokeArgs = NonNullInvokeArgs,
> {
  readonly kind: "bound-read" | "bound-write";
  readonly endpoint: {
    readonly kind: "read" | "write";
    run(args?: any, options?: any): Promise<Result>;
  };
  readonly select: (source: {
    readonly props: Props;
    readonly ctx: Ctx;
    readonly event: Event;
  }) => TArgs;
}

export type InvokeRunFn<
  Ctx extends Record<string, unknown>,
  Props = Record<string, unknown>,
  Result = any,
  Stores = Record<string, any>,
  Event = any,
> = (
  ctx: Ctx,
  env: MachineEnv<Props, Event, undefined, Stores>,
) => Promise<Result> | Result;

export type InvokeRunTarget<
  Ctx extends Record<string, unknown>,
  Props = Record<string, unknown>,
  Result = any,
  Stores = Record<string, any>,
  Event = any,
> =
  | InvokeRunFn<Ctx, Props, Result, Stores, Event>
  | InvokeBareEndpoint<Result>
  | InvokeBoundEndpoint<Props, Ctx, Event, Result, NonNullInvokeArgs>;

export interface InvokeEndpointRunResult {
  readonly promise: Promise<unknown>;
  readonly cancel?: () => void;
}

export type InvokeEndpointRunner<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  Props = Record<string, unknown>,
> = (
  target: InvokeBareEndpoint | InvokeBoundEndpoint<Props, Ctx, any, any>,
  source: {
    readonly props: Props;
    readonly ctx: Ctx;
    readonly event: any;
  },
) => InvokeEndpointRunResult;

declare const neverSatisfied: unique symbol;

/**
 * No value has this type. Naming literals in the return type of `assign` makes
 * TypeScript keep `{ mode: "edit" }` as `"edit"` rather than widen it to
 * `string`, which `ctx: { mode: "view" | "edit" }` would reject.
 */
export interface KeepLiterals {
  readonly [neverSatisfied]: never;
  readonly [key: string]: "" | 0 | false | KeepLiterals;
}

export interface TransitionConfig<
  Ctx extends Record<string, unknown>,
  StateName extends string = string,
  Props = Record<string, unknown>,
  EventPayload = any,
  ErrorValue = Error | undefined,
  Stores = Record<string, any>,
> {
  readonly to?: StateName;
  readonly guard?: (
    ctx: Ctx,
    env: MachineEnv<Props, EventPayload, ErrorValue, Stores>,
  ) => boolean;
  readonly assign?: (
    ctx: Ctx,
    env: MachineEnv<Props, EventPayload, ErrorValue, Stores>,
  ) => Partial<Ctx> | void | KeepLiterals;
  /**
   * Runs once the new state and ctx are set, before the target's `enter`. Use
   * it to hand a typed result on, such as sending it to a store.
   */
  readonly effect?: (
    ctx: Ctx,
    env: MachineEnv<Props, EventPayload, ErrorValue, Stores>,
  ) => void;
}

export interface InvokeConfig<
  Ctx extends Record<string, unknown>,
  StateName extends string = string,
  Props = Record<string, unknown>,
  Result = any,
  Stores = Record<string, any>,
  Event = any,
> {
  readonly run: InvokeRunTarget<Ctx, Props, Result, Stores, Event>;
  readonly onDone: TransitionConfig<
    Ctx,
    StateName,
    Props,
    Result,
    undefined,
    Stores
  >;
  readonly onError: TransitionConfig<
    Ctx,
    StateName,
    Props,
    undefined,
    Error,
    Stores
  >;
}

export type RedirectTarget = { readonly path: string } | string;

export type OnTransitions<
  Ctx extends Record<string, unknown>,
  StateName extends string = string,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
  Events extends EventsSchemaMap = EventsSchemaMap,
> = {
  readonly [K in keyof Events & string]?: TransitionConfig<
    Ctx,
    StateName,
    Props,
    InferEventOutput<Events[K]>,
    undefined,
    Stores
  >;
};

export interface StateConfig<
  Ctx extends Record<string, unknown>,
  StateName extends string = string,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
  Events extends EventsSchemaMap = EventsSchemaMap,
> {
  readonly enter?: (
    ctx: Ctx,
    env: MachineEnv<Props, AllEventsPayload<Events>, Error | undefined, Stores>,
  ) => void;
  readonly exit?: (
    ctx: Ctx,
    env: MachineEnv<Props, AllEventsPayload<Events>, Error | undefined, Stores>,
  ) => void;
  readonly redirect?:
    | ((
        ctx: Ctx,
        env: MachineEnv<
          Props,
          AllEventsPayload<Events>,
          Error | undefined,
          Stores
        >,
      ) => RedirectTarget | null | undefined | false | void)
    | RedirectTarget;
  readonly on?: OnTransitions<Ctx, StateName, Props, Stores, Events>;
  readonly invoke?: InvokeConfig<
    Ctx,
    StateName,
    Props,
    any,
    Stores,
    AllEventsPayload<Events>
  >;
  readonly after?: Record<
    number,
    TransitionConfig<Ctx, StateName, Props, undefined, undefined, Stores>
  >;
}

export interface MachineDefinition<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<Ctx, string, Props, Stores, Events>
  > = Record<string, StateConfig<Ctx, string, any, any, any>>,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
  Events extends EventsSchemaMap = EventsSchemaMap,
> {
  readonly initial: NoInfer<keyof States & string>;
  readonly ctx: Ctx | ((props: Props) => Ctx);
  readonly events?: Events;
  readonly states: States;
}

export interface CompletedTransition {
  readonly event: string;
  readonly payload: unknown;
}

export interface MachineOptions<
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
  Ctx extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly props?: Props;
  readonly nav?: MachineNav;
  readonly stores?: Stores;
  readonly runEndpoint?: InvokeEndpointRunner<Ctx, Props>;
  readonly onTrace?: (event: TraceEvent<any, any>) => void;
  /** Called once a transition has completed, before any queued event runs. */
  readonly onTransition?: (transition: CompletedTransition) => void;
  readonly maxTraceLength?: number;
  readonly clock?: () => number;
}

export interface MachineSnapshot<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  StateName extends string = string,
> {
  readonly state: StateName;
  readonly ctx: Ctx;
}

export type ExtractEvents<States> = {
  [S in keyof States]: States[S] extends { on?: infer On }
    ? On extends Record<string, unknown>
      ? keyof On & string
      : never
    : never;
}[keyof States];

export interface MachineInstance<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  StateName extends string = string,
  Events extends EventsSchemaMap | string = EventsSchemaMap,
> {
  readonly state: StateName;
  readonly ctx: Ctx;
  readonly events?: Events extends EventsSchemaMap ? Readonly<Events> : EventsSchemaMap;
  send: [Events] extends [string]
    ? (event: Events | (string & {}), payload?: unknown) => boolean
    : <K extends keyof Events & string>(
        event: K,
        ...args: EventSendArgs<Extract<Events, EventsSchemaMap>, K>
      ) => boolean;
  can: [Events] extends [string]
    ? (event: Events | (string & {}), payload?: unknown) => boolean
    : <K extends keyof Events & string>(
        event: K,
        ...args: EventSendArgs<Extract<Events, EventsSchemaMap>, K>
      ) => boolean;
  snapshot(): MachineSnapshot<Ctx, StateName>;
  trace(): ReadonlyArray<TraceEvent<Ctx, StateName>>;
  subscribe(
    listener: (snapshot: MachineSnapshot<Ctx, StateName>) => void,
  ): () => void;
  stop(): void;
}
