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
> = (
  ctx: Ctx,
  env: MachineEnv<Props, any, undefined, Stores>,
) => Promise<Result> | Result;

export type InvokeRunTarget<
  Ctx extends Record<string, unknown>,
  Props = Record<string, unknown>,
  Result = any,
  Stores = Record<string, any>,
> =
  | InvokeRunFn<Ctx, Props, Result, Stores>
  | InvokeBareEndpoint<Result>
  | InvokeBoundEndpoint<Props, Ctx, any, Result, NonNullInvokeArgs>;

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
  readonly run: InvokeRunTarget<Ctx, Props, Result, Stores>;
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
  readonly redirect?:
    | ((
        ctx: Ctx,
        env: MachineEnv<Props, any, Error | undefined, Stores>,
      ) => RedirectTarget | null | undefined | false | void)
    | RedirectTarget;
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
  Ctx extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly props?: Props;
  readonly nav?: MachineNav;
  readonly stores?: Stores;
  readonly runEndpoint?: InvokeEndpointRunner<Ctx, Props>;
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
  can(event: EventName | (string & {}), payload?: unknown): boolean;
  snapshot(): MachineSnapshot<Ctx, StateName>;
  trace(): ReadonlyArray<TraceEvent<Ctx, StateName>>;
  subscribe(
    listener: (snapshot: MachineSnapshot<Ctx, StateName>) => void,
  ): () => void;
  stop(): void;
}
