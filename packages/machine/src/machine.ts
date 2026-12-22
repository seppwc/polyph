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
    StateConfig<Ctx, keyof States & string, Props, Stores>
  > = Record<string, StateConfig<Ctx, string, Record<string, unknown>>>,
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
}

export interface MachineSnapshot<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  StateName extends string = string,
> {
  readonly state: StateName;
  readonly ctx: Ctx;
}

export type TraceEvent<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  StateName extends string = string,
> =
  | {
      readonly type: "init";
      readonly state: StateName;
      readonly ctx: Ctx;
      readonly timestamp: number;
    }
  | {
      readonly type: "transition";
      readonly from: StateName;
      readonly to: StateName;
      readonly event: string;
      readonly payload?: unknown;
      readonly ctx: Ctx;
      readonly timestamp: number;
    }
  | {
      readonly type: "blocked";
      readonly state: StateName;
      readonly event: string;
      readonly payload?: unknown;
      readonly reason: "guard";
      readonly timestamp: number;
    }
  | {
      readonly type: "ignored";
      readonly state: StateName;
      readonly event: string;
      readonly payload?: unknown;
      readonly reason: "no-transition" | "stopped";
      readonly timestamp: number;
    };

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
  States extends Record<string, StateConfig<Ctx, keyof States & string, Props>>,
  Props,
>(def: MachineDefinition<Ctx, States, Props>): void {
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

export function machine<
  Ctx extends Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<Ctx, keyof States & string, Props, Stores>
  >,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
>(
  def: MachineDefinition<Ctx, States, Props, Stores>,
  options: MachineOptions<Props, Stores> = {},
): MachineInstance<Ctx, keyof States & string, ExtractEvents<States>> {
  type StateName = keyof States & string;
  type EventName = ExtractEvents<States>;

  validateDefinition(def);

  const props = (options.props ?? {}) as Props;
  const nav = options.nav ?? DEFAULT_NAV;
  const stores = (options.stores ?? {}) as Stores;
  const maxTraceLength = options.maxTraceLength ?? 500;

  const initialRawCtx =
    typeof def.ctx === "function" ? def.ctx(props) : def.ctx;
  let currentCtx: Ctx = Object.freeze({ ...initialRawCtx });
  let currentState: StateName = def.initial;
  let stopped = false;
  let epoch = 0;

  const activeTimers = new Set<ReturnType<typeof setTimeout>>();
  const onHandlers = new Map<string, (payload?: unknown) => void>();
  const listeners = new Set<
    (snapshot: MachineSnapshot<Ctx, StateName>) => void
  >();
  const traceLog: Array<TraceEvent<Ctx, StateName>> = [];

  function recordTrace(event: TraceEvent<Ctx, StateName>): void {
    traceLog.push(event);
    if (traceLog.length > maxTraceLength) {
      traceLog.shift();
    }
    options.onTrace?.(event);
  }

  function clearTimers(): void {
    for (const timer of activeTimers) {
      clearTimeout(timer);
    }
    activeTimers.clear();
  }

  function notify(): void {
    const snap = snapshot();
    for (const listener of listeners) {
      listener(snap);
    }
  }

  function snapshot(): MachineSnapshot<Ctx, StateName> {
    return {
      state: currentState,
      ctx: currentCtx,
    };
  }

  function enterState(
    stateName: StateName,
    env: MachineEnv<Props, any, any, Stores>,
  ): void {
    if (stopped) return;
    const stateDef = def.states[stateName];
    if (!stateDef) return;

    const enterEpoch = epoch;

    if (stateDef.enter) {
      stateDef.enter(currentCtx, env);
      if (stopped || epoch !== enterEpoch) return;
    }

    if (stateDef.after) {
      for (const [delayKey, transition] of Object.entries(stateDef.after)) {
        const delay = Number(delayKey);
        const timer = setTimeout(() => {
          activeTimers.delete(timer);
          if (stopped || epoch !== enterEpoch) return;
          const timerEnv: MachineEnv<Props, undefined, undefined, Stores> = {
            props,
            event: undefined,
            error: undefined,
            nav,
            stores,
          };
          executeTransition(`after:${delay}`, transition, undefined, timerEnv);
        }, delay);
        activeTimers.add(timer);
      }
    }

    if (stateDef.invoke) {
      const invokeConfig = stateDef.invoke;
      const invokeEnv: MachineEnv<Props, undefined, undefined, Stores> = {
        props,
        event: undefined,
        error: undefined,
        nav,
        stores,
      };

      let resultPromise: Promise<unknown>;
      try {
        resultPromise = Promise.resolve(invokeConfig.src(currentCtx, invokeEnv));
      } catch (err) {
        resultPromise = Promise.reject(err);
      }

      resultPromise.then(
        (data) => {
          if (stopped || epoch !== enterEpoch) return;
          const doneEnv: MachineEnv<Props, any, undefined, Stores> = {
            props,
            event: data,
            error: undefined,
            nav,
            stores,
          };
          executeTransition("invoke.done", invokeConfig.onDone, data, doneEnv);
        },
        (err) => {
          if (stopped || epoch !== enterEpoch) return;
          const error = normalizeError(err);
          const errEnv: MachineEnv<Props, undefined, Error, Stores> = {
            props,
            event: undefined,
            error,
            nav,
            stores,
          };
          executeTransition(
            "invoke.error",
            invokeConfig.onError,
            error,
            errEnv,
          );
        },
      );
    }
  }

  function executeTransition(
    eventName: string,
    transition: TransitionConfig<Ctx, StateName, Props, any, any, Stores>,
    payload: unknown,
    env: MachineEnv<Props, any, any, Stores>,
  ): boolean {
    if (transition.guard && !transition.guard(currentCtx, env)) {
      recordTrace({
        type: "blocked",
        state: currentState,
        event: eventName,
        payload,
        reason: "guard",
        timestamp: Date.now(),
      });
      return false;
    }

    const prevState = currentState;
    const isExternal = transition.to !== undefined;
    const targetState: StateName = isExternal
      ? (transition.to as StateName)
      : prevState;

    if (isExternal) {
      epoch += 1;
      clearTimers();
      def.states[prevState]?.exit?.(currentCtx, env);
    }

    if (transition.assign) {
      const partial = transition.assign(currentCtx, env);
      currentCtx = mergeCtx(currentCtx, partial);
    }

    currentState = targetState;

    recordTrace({
      type: "transition",
      from: prevState,
      to: targetState,
      event: eventName,
      payload,
      ctx: currentCtx,
      timestamp: Date.now(),
    });

    if (isExternal) {
      enterState(targetState, env);
    }

    notify();
    return true;
  }

  function send(event: EventName | (string & {}), payload?: unknown): boolean {
    if (stopped) {
      recordTrace({
        type: "ignored",
        state: currentState,
        event,
        payload,
        reason: "stopped",
        timestamp: Date.now(),
      });
      return false;
    }

    const stateDef = def.states[currentState];
    const transition = stateDef?.on?.[event];
    if (!transition) {
      recordTrace({
        type: "ignored",
        state: currentState,
        event,
        payload,
        reason: "no-transition",
        timestamp: Date.now(),
      });
      return false;
    }

    const env: MachineEnv<Props, unknown, undefined, Stores> = {
      props,
      event: payload,
      error: undefined,
      nav,
      stores,
    };

    return executeTransition(event, transition, payload, env);
  }

  function on(event: EventName | (string & {})): (payload?: unknown) => void {
    let handler = onHandlers.get(event);
    if (!handler) {
      handler = (payload?: unknown) => {
        send(event, payload);
      };
      onHandlers.set(event, handler);
    }
    return handler;
  }

  function can(event: EventName | (string & {}), payload?: unknown): boolean {
    if (stopped) return false;
    const stateDef = def.states[currentState];
    const transition = stateDef?.on?.[event];
    if (!transition) return false;
    if (!transition.guard) return true;
    const env: MachineEnv<Props, unknown, undefined, Stores> = {
      props,
      event: payload,
      error: undefined,
      nav,
      stores,
    };
    return Boolean(transition.guard(currentCtx, env));
  }

  function trace(): ReadonlyArray<TraceEvent<Ctx, StateName>> {
    return traceLog.slice();
  }

  function subscribe(
    listener: (snapshot: MachineSnapshot<Ctx, StateName>) => void,
  ): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function stop(): void {
    if (stopped) return;
    stopped = true;
    epoch += 1;
    clearTimers();
    listeners.clear();
  }

  recordTrace({
    type: "init",
    state: currentState,
    ctx: currentCtx,
    timestamp: Date.now(),
  });

  enterState(currentState, {
    props,
    event: undefined,
    error: undefined,
    nav,
    stores,
  });

  return {
    get state() {
      return currentState;
    },
    get ctx() {
      return currentCtx;
    },
    send,
    on,
    can,
    snapshot,
    trace,
    subscribe,
    stop,
  };
}
