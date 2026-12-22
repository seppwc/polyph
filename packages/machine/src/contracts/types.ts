import type { TraceEvent } from "../trace/trace-log";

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
  readonly nav: MachineNav;
  readonly stores: Stores;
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
  ) => Partial<Ctx> | void;
}

export interface InvokeConfig<
  Ctx extends Record<string, unknown>,
  StateName extends string = string,
  Props = Record<string, unknown>,
  Result = any,
  Stores = Record<string, any>,
> {
  readonly src: (
    ctx: Ctx,
    env: MachineEnv<Props, undefined, undefined, Stores>,
  ) => Promise<Result> | Result;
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

export interface StateConfig<
  Ctx extends Record<string, unknown>,
  StateName extends string = string,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
> {
  readonly enter?: (
    ctx: Ctx,
    env: MachineEnv<Props, any, Error | undefined, Stores>,
  ) => void;
  readonly exit?: (
    ctx: Ctx,
    env: MachineEnv<Props, any, Error | undefined, Stores>,
  ) => void;
  readonly on?: Record<
    string,
    TransitionConfig<Ctx, StateName, Props, any, undefined, Stores>
  >;
  readonly invoke?: InvokeConfig<Ctx, StateName, Props, any, Stores>;
  readonly after?: Record<
    number,
    TransitionConfig<Ctx, StateName, Props, undefined, undefined, Stores>
  >;
}

export interface MachineDefinition<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<Ctx, string, Props, Stores>
  > = Record<string, StateConfig<Ctx, string, any, any>>,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
> {
  readonly initial: keyof States & string;
  readonly ctx: Ctx | ((props: Props) => Ctx);
  readonly states: States;
}

export interface MachineOptions<
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
> {
  readonly props?: Props;
  readonly nav?: MachineNav;
  readonly stores?: Stores;
  readonly onTrace?: (event: TraceEvent<any, any>) => void;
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
  EventName extends string = string,
> {
  readonly state: StateName;
  readonly ctx: Ctx;
  send(event: EventName | (string & {}), payload?: unknown): boolean;
  on(event: EventName | (string & {})): (payload?: unknown) => void;
  can(event: EventName | (string & {}), payload?: unknown): boolean;
  snapshot(): MachineSnapshot<Ctx, StateName>;
  trace(): ReadonlyArray<TraceEvent<Ctx, StateName>>;
  subscribe(
    listener: (snapshot: MachineSnapshot<Ctx, StateName>) => void,
  ): () => void;
  stop(): void;
}
