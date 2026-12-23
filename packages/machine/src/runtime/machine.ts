import type {
  ExtractEvents,
  MachineDefinition,
  MachineEnv,
  MachineInstance,
  MachineNav,
  MachineOptions,
  MachineSnapshot,
  StateConfig,
  TransitionConfig,
} from "../contracts/types";
import { TraceLog, type TraceEvent } from "../trace/trace-log";
import { validateDefinition } from "../validation/validate-definition";
import { mergeCtx, normalizeError } from "./context";
import { TimerRegistry } from "./timer-registry";

const DEFAULT_NAV: MachineNav = {
  go: () => {},
};

export class StateMachineRuntime<
  Ctx extends Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<Ctx, string, Props, Stores, Queries>
  >,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
  Queries = Record<string, any>,
> implements
    MachineInstance<Ctx, keyof States & string, ExtractEvents<States>>
{
  private readonly def: MachineDefinition<
    Ctx,
    States,
    Props,
    Stores,
    Queries
  >;
  private readonly props: Props;
  private readonly nav: MachineNav;
  private readonly stores: Stores;
  private readonly queries: Queries;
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
    def: MachineDefinition<Ctx, States, Props, Stores, Queries>,
    options: MachineOptions<Props, Stores, Queries> = {},
  ) {
    validateDefinition(def);
    this.def = def;
    this.props = (options.props ?? {}) as Props;
    this.nav = options.nav ?? DEFAULT_NAV;
    this.stores = (options.stores ?? {}) as Stores;
    this.queries = (options.queries ?? {}) as Queries;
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
  ): MachineEnv<Props, EventPayload, ErrorValue, Stores, Queries> {
    return {
      props: this.props,
      event,
      error,
      stores: this.stores,
      queries: this.queries,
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
    env: MachineEnv<Props, any, any, Stores, Queries>,
  ): void {
    if (this.stopped) return;
    const stateDef = this.def.states[stateName];
    if (!stateDef) return;

    const enterEpoch = this.timers.epoch;

    if (stateDef.enter) {
      stateDef.enter(this.currentCtx, env);
      if (this.stopped || !this.timers.isCurrent(enterEpoch)) return;
    }

    if (stateDef.redirect !== undefined) {
      const target =
        typeof stateDef.redirect === "function"
          ? (
              stateDef.redirect as (
                ctx: Ctx,
                env: MachineEnv<Props, any, any, Stores, Queries>,
              ) => unknown
            )(this.currentCtx, env)
          : stateDef.redirect;
      if (
        target !== undefined &&
        target !== null &&
        target !== false &&
        target !== ""
      ) {
        this.nav.go(target);
        if (this.stopped || !this.timers.isCurrent(enterEpoch)) return;
      }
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
      Stores,
      Queries
    >,
    payload: unknown,
    env: MachineEnv<Props, any, any, Stores, Queries>,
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
    StateConfig<Ctx, string, Props, Stores, Queries>
  >,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
  Queries = Record<string, any>,
>(
  def: MachineDefinition<Ctx, States, Props, Stores, Queries>,
  options: MachineOptions<Props, Stores, Queries> = {},
): MachineInstance<Ctx, keyof States & string, ExtractEvents<States>> {
  return new StateMachineRuntime(def, options);
}
