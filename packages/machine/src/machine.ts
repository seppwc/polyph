import { TimerRegistry } from "./timer-registry";
import { TraceLog, type TraceEvent } from "./trace-log";

export type { TraceEvent, TraceLogOptions } from "./trace-log";
export { TraceLog } from "./trace-log";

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
  readonly onDone: TransitionConfig<Ctx, StateName, Props, Result, undefined, Stores>;
  readonly onError: TransitionConfig<Ctx, StateName, Props, undefined, Error, Stores>;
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

type ExtractEvents<States> = {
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

const DEFAULT_NAV: MachineNav = {
  go: () => {},
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeCtx<Ctx extends Record<string, unknown>>(
  prev: Ctx,
  partial: Partial<Ctx> | void | null,
): Ctx {
  if (!partial || typeof partial !== "object") {
    return prev;
  }
  const keys = Object.keys(partial) as Array<keyof Ctx>;
  let changed = false;
  for (const key of keys) {
    if (!Object.is(prev[key], partial[key])) {
      changed = true;
      break;
    }
  }
  if (!changed) {
    return prev;
  }
  return Object.freeze({ ...prev, ...partial });
}

function normalizeError(err: unknown): Error {
  if (err instanceof Error) {
    return err;
  }
  return new Error(typeof err === "string" ? err : String(err));
}

function validateTransition<Ctx extends Record<string, unknown>>(
  transition: unknown,
  states: Record<string, unknown>,
  location: string,
): void {
  if (!isPlainObject(transition)) {
    throw new Error(
      `Invalid transition at ${location}: transitions must be plain objects { to?, guard?, assign? }`,
    );
  }
  if (
    transition.to !== undefined &&
    (typeof transition.to !== "string" || !(transition.to in states))
  ) {
    throw new Error(
      `Invalid transition target "${String(transition.to)}" at ${location}: state does not exist`,
    );
  }
}

function validateDefinition<
  Ctx extends Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<Ctx, string, Props, Stores>
  >,
  Props,
  Stores,
>(def: MachineDefinition<Ctx, States, Props, Stores>): void {
  if (!isPlainObject(def.states)) {
    throw new Error("Machine definition requires a states object");
  }
  if (typeof def.initial !== "string" || !(def.initial in def.states)) {
    throw new Error(
      `Invalid initial state "${String(def.initial)}": state does not exist in states`,
    );
  }

  for (const [stateName, stateDef] of Object.entries(def.states)) {
    if (!isPlainObject(stateDef)) {
      throw new Error(`State "${stateName}" must be a plain object`);
    }

    if (stateDef.on !== undefined) {
      if (!isPlainObject(stateDef.on)) {
        throw new Error(`State "${stateName}.on" must be a plain object`);
      }
      for (const [eventName, transition] of Object.entries(stateDef.on)) {
        validateTransition(
          transition,
          def.states,
          `states.${stateName}.on.${eventName}`,
        );
      }
    }

    if (stateDef.invoke !== undefined) {
      if (!isPlainObject(stateDef.invoke)) {
        throw new Error(`State "${stateName}.invoke" must be a plain object`);
      }
      if (typeof stateDef.invoke.src !== "function") {
        throw new Error(
          `State "${stateName}.invoke.src" must be a function`,
        );
      }
      if (!stateDef.invoke.onError) {
        throw new Error(
          `State "${stateName}.invoke" is missing required "onError" transition (POLYPH410)`,
        );
      }
      if (!stateDef.invoke.onDone) {
        throw new Error(
          `State "${stateName}.invoke" is missing required "onDone" transition`,
        );
      }
      validateTransition(
        stateDef.invoke.onDone,
        def.states,
        `states.${stateName}.invoke.onDone`,
      );
      validateTransition(
        stateDef.invoke.onError,
        def.states,
        `states.${stateName}.invoke.onError`,
      );
    }

    if (stateDef.after !== undefined) {
      if (!isPlainObject(stateDef.after)) {
        throw new Error(`State "${stateName}.after" must be a plain object`);
      }
      for (const [delayKey, transition] of Object.entries(stateDef.after)) {
        const delay = Number(delayKey);
        if (!Number.isFinite(delay) || delay < 0) {
          throw new Error(
            `Invalid after delay "${delayKey}" in state "${stateName}": expected non-negative number`,
          );
        }
        validateTransition(
          transition,
          def.states,
          `states.${stateName}.after.${delayKey}`,
        );
      }
    }
  }
}

export class StateMachineRuntime<
  Ctx extends Record<string, unknown>,
  States extends Record<string, StateConfig<Ctx, string, Props, Stores>>,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
> implements
    MachineInstance<Ctx, keyof States & string, ExtractEvents<States>>
{
  private readonly def: MachineDefinition<Ctx, States, Props, Stores>;
  private readonly props: Props;
  private readonly nav: MachineNav;
  private readonly stores: Stores;
  private readonly timers = new TimerRegistry();
  private readonly traceLog: TraceLog<Ctx, keyof States & string>;
  private readonly onHandlers = new Map<string, (payload?: unknown) => void>();
  private readonly listeners = new Set<
    (snapshot: MachineSnapshot<Ctx, keyof States & string>) => void
  >();

  private currentCtx: Ctx;
  private currentState: keyof States & string;
  private stopped = false;

  constructor(
    def: MachineDefinition<Ctx, States, Props, Stores>,
    options: MachineOptions<Props, Stores> = {},
  ) {
    validateDefinition(def);
    this.def = def;
    this.props = (options.props ?? {}) as Props;
    this.nav = options.nav ?? DEFAULT_NAV;
    this.stores = (options.stores ?? {}) as Stores;
    this.traceLog = new TraceLog<Ctx, keyof States & string>({
      maxLength: options.maxTraceLength,
      clock: options.clock,
      onTrace: options.onTrace,
    });

    const initialRawCtx =
      typeof def.ctx === "function" ? def.ctx(this.props) : def.ctx;
    this.currentCtx = Object.freeze({ ...initialRawCtx });
    this.currentState = def.initial;

    this.traceLog.recordInit(this.currentState, this.currentCtx);
    this.enterState(this.currentState, this.createEnv(undefined, undefined));
  }

  get state(): keyof States & string {
    return this.currentState;
  }

  get ctx(): Ctx {
    return this.currentCtx;
  }

  readonly snapshot = (): MachineSnapshot<Ctx, keyof States & string> => ({
    state: this.currentState,
    ctx: this.currentCtx,
  });

  readonly send = (
    event: ExtractEvents<States> | (string & {}),
    payload?: unknown,
  ): boolean => {
    if (this.stopped) {
      this.traceLog.recordIgnored(this.currentState, event, payload, "stopped");
      return false;
    }

    const stateDef = this.def.states[this.currentState];
    const transition = stateDef?.on?.[event];
    if (!transition) {
      this.traceLog.recordIgnored(
        this.currentState,
        event,
        payload,
        "no-transition",
      );
      return false;
    }

    return this.executeTransition(
      event,
      transition,
      payload,
      this.createEnv(payload, undefined),
    );
  };

  readonly on = (
    event: ExtractEvents<States> | (string & {}),
  ): ((payload?: unknown) => void) => {
    let handler = this.onHandlers.get(event);
    if (!handler) {
      handler = (payload?: unknown) => {
        this.send(event, payload);
      };
      this.onHandlers.set(event, handler);
    }
    return handler;
  };

  readonly can = (
    event: ExtractEvents<States> | (string & {}),
    payload?: unknown,
  ): boolean => {
    if (this.stopped) return false;
    const stateDef = this.def.states[this.currentState];
    const transition = stateDef?.on?.[event];
    if (!transition) return false;
    if (!transition.guard) return true;
    return Boolean(
      transition.guard(this.currentCtx, this.createEnv(payload, undefined)),
    );
  };

  readonly trace = (): ReadonlyArray<
    TraceEvent<Ctx, keyof States & string>
  > => this.traceLog.entries();

  readonly subscribe = (
    listener: (snapshot: MachineSnapshot<Ctx, keyof States & string>) => void,
  ): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly stop = (): void => {
    if (this.stopped) return;
    this.stopped = true;
    this.timers.invalidate();
    this.listeners.clear();
  };

  private createEnv<EventPayload, ErrorValue>(
    event: EventPayload,
    error: ErrorValue,
  ): MachineEnv<Props, EventPayload, ErrorValue, Stores> {
    return {
      props: this.props,
      event,
      error,
      nav: this.nav,
      stores: this.stores,
    };
  }

  private notify(): void {
    const snap = this.snapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private enterState(
    stateName: keyof States & string,
    env: MachineEnv<Props, any, any, Stores>,
  ): void {
    if (this.stopped) return;
    const stateDef = this.def.states[stateName];
    if (!stateDef) return;

    const enterEpoch = this.timers.epoch;

    if (stateDef.enter) {
      stateDef.enter(this.currentCtx, env);
      if (this.stopped || !this.timers.isCurrent(enterEpoch)) return;
    }

    if (stateDef.after) {
      for (const [delayKey, transition] of Object.entries(stateDef.after)) {
        const delay = Number(delayKey);
        this.timers.schedule(delay, enterEpoch, () => {
          if (this.stopped) return;
          this.executeTransition(
            `after:${delay}`,
            transition,
            undefined,
            this.createEnv(undefined, undefined),
          );
        });
      }
    }

    if (stateDef.invoke) {
      const invokeConfig = stateDef.invoke;
      const invokeEnv = this.createEnv(undefined, undefined);

      let resultPromise: Promise<unknown>;
      try {
        resultPromise = Promise.resolve(
          invokeConfig.src(this.currentCtx, invokeEnv),
        );
      } catch (err) {
        resultPromise = Promise.reject(err);
      }

      resultPromise.then(
        (data) => {
          if (this.stopped || !this.timers.isCurrent(enterEpoch)) return;
          this.executeTransition(
            "invoke.done",
            invokeConfig.onDone,
            data,
            this.createEnv(data, undefined),
          );
        },
        (err) => {
          if (this.stopped || !this.timers.isCurrent(enterEpoch)) return;
          const error = normalizeError(err);
          this.executeTransition(
            "invoke.error",
            invokeConfig.onError,
            error,
            this.createEnv(undefined, error),
          );
        },
      );
    }
  }

  private executeTransition(
    eventName: string,
    transition: TransitionConfig<
      Ctx,
      keyof States & string,
      Props,
      any,
      any,
      Stores
    >,
    payload: unknown,
    env: MachineEnv<Props, any, any, Stores>,
  ): boolean {
    if (transition.guard && !transition.guard(this.currentCtx, env)) {
      this.traceLog.recordBlocked(this.currentState, eventName, payload);
      return false;
    }

    const prevState = this.currentState;
    const isExternal = transition.to !== undefined;
    const targetState = (
      isExternal ? transition.to : prevState
    ) as keyof States & string;

    if (isExternal) {
      this.timers.invalidate();
      this.def.states[prevState]?.exit?.(this.currentCtx, env);
    }

    if (transition.assign) {
      const partial = transition.assign(this.currentCtx, env);
      this.currentCtx = mergeCtx(this.currentCtx, partial);
    }

    this.currentState = targetState;
    this.traceLog.recordTransition(
      prevState,
      targetState,
      eventName,
      payload,
      this.currentCtx,
    );

    if (isExternal) {
      this.enterState(targetState, env);
    }

    this.notify();
    return true;
  }
}

export function machine<
  Ctx extends Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<Ctx, string, Props, Stores>
  >,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
>(
  def: MachineDefinition<Ctx, States, Props, Stores>,
  options: MachineOptions<Props, Stores> = {},
): MachineInstance<Ctx, keyof States & string, ExtractEvents<States>> {
  return new StateMachineRuntime(def, options);
}
