import { adaptStandardSchema } from "@polyph/schema";
import type {
  EventsSchemaMap,
  InvokeBareEndpoint,
  InvokeBoundEndpoint,
  InvokeEndpointRunner,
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
import { RunToCompletionQueue } from "./run-to-completion-queue";
import { StateLifetime } from "./state-lifetime";

const DEFAULT_NAV: MachineNav = {
  go: () => {},
};

function isDevOrTest(): boolean {
  if (typeof process !== "undefined" && process.env) {
    return process.env.NODE_ENV !== "production";
  }
  const metaEnv = (
    import.meta as { env?: { PROD?: boolean; MODE?: string } }
  ).env;
  if (metaEnv) {
    if (metaEnv.PROD === true || metaEnv.MODE === "production") {
      return false;
    }
  }
  return true;
}

function runFallbackEndpoint(
  target: InvokeBareEndpoint | InvokeBoundEndpoint<any, any, any, any>,
  source: { readonly props: any; readonly ctx: any; readonly event: any },
): Promise<unknown> {
  if (target.kind === "bound-read" || target.kind === "bound-write") {
    const args = target.select(source);
    if (args === null) {
      return Promise.reject(
        new Error("POLYPH512: null is not allowed in invoke.run."),
      );
    }
    return Promise.resolve(target.endpoint.run(args));
  }
  return Promise.resolve((target as InvokeBareEndpoint).run());
}

export class StateMachineRuntime<
  Ctx extends Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<Ctx, string, Props, Stores, Events>
  >,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
  Events extends EventsSchemaMap = Record<string, never>,
> implements
    MachineInstance<Ctx, keyof States & string, Events>
{
  private readonly def: MachineDefinition<
    Ctx,
    States,
    Props,
    Stores,
    Events
  >;
  private readonly eventsMap: Events;
  private readonly props: Props;
  private readonly nav: MachineNav;
  private readonly stores: Stores;
  private readonly runEndpoint?: InvokeEndpointRunner<Ctx, Props>;
  private readonly lifetime = new StateLifetime();
  private readonly queue = new RunToCompletionQueue();
  private readonly onTransition: MachineOptions["onTransition"];
  private readonly traceLog: TraceLog<Ctx, keyof States & string>;
  private readonly listeners = new Set<
    (snapshot: MachineSnapshot<Ctx, keyof States & string>) => void
  >();

  private currentCtx: Ctx;
  private currentState: keyof States & string;
  private stopped = false;

  constructor(
    def: MachineDefinition<Ctx, States, Props, Stores, Events>,
    options: MachineOptions<Props, Stores, Ctx> = {},
  ) {
    validateDefinition(def);
    this.def = def;
    this.eventsMap = (def.events ?? {}) as Events;
    this.props = (options.props ?? {}) as Props;
    this.nav = options.nav ?? DEFAULT_NAV;
    this.stores = (options.stores ?? {}) as Stores;
    this.runEndpoint = options.runEndpoint;
    this.onTransition = options.onTransition;
    this.traceLog = new TraceLog<Ctx, keyof States & string>({
      maxLength: options.maxTraceLength,
      clock: options.clock,
      onTrace: options.onTrace,
    });

    const initialRawCtx =
      typeof def.ctx === "function" ? def.ctx(this.props) : def.ctx;
    this.currentCtx = Object.freeze({ ...initialRawCtx });
    this.currentState = def.initial;

    this.queue.run(() => {
      this.traceLog.recordInit(this.currentState, this.currentCtx);
      this.enterState(this.currentState, this.createEnv(undefined, undefined));
    }, undefined);
  }

  get state(): keyof States & string {
    return this.currentState;
  }

  get ctx(): Ctx {
    return this.currentCtx;
  }

  get events(): MachineInstance<Ctx, keyof States & string, Events>["events"] {
    return this.eventsMap as MachineInstance<
      Ctx,
      keyof States & string,
      Events
    >["events"];
  }

  readonly snapshot = (): MachineSnapshot<Ctx, keyof States & string> => ({
    state: this.currentState,
    ctx: this.currentCtx,
  });

  /**
   * Applies the event schema, including its defaults and transforms. Invalid
   * payloads throw in development and tests, and pass through unparsed in
   * production.
   */
  private parseEventPayload(event: string, payload: unknown): unknown {
    if (!(event in this.eventsMap)) {
      return payload;
    }
    const schema = this.eventsMap[event];
    if (schema === null || schema === undefined) {
      if (payload !== undefined && isDevOrTest()) {
        throw new Error(`Event "${event}" does not accept a payload`);
      }
      return payload;
    }
    const adapted = adaptStandardSchema(schema);
    if (isDevOrTest()) {
      return adapted.parse(payload);
    }
    const result = adapted.safeParse(payload);
    return result.success ? result.data : payload;
  }

  /**
   * Sends an event and returns whether it caused a transition. An event sent
   * while the machine is mid-transition (from `enter`, `exit`, `assign`,
   * `onTrace`, or a subscriber) runs after that transition completes, and
   * `send` returns `true` to mean it was queued.
   */
  readonly send = ((event: string, payload?: unknown): boolean => {
    return this.queue.run(() => this.processEvent(event, payload), true);
  }) as MachineInstance<Ctx, keyof States & string, Events>["send"];

  private processEvent(event: string, payload: unknown): boolean {
    if (this.stopped) {
      this.traceLog.recordIgnored(this.currentState, event, payload, "stopped");
      return false;
    }

    const validatedPayload = this.parseEventPayload(event, payload);

    const stateDef = this.def.states[this.currentState];
    const transition = stateDef?.on?.[event];
    if (!transition) {
      this.traceLog.recordIgnored(
        this.currentState,
        event,
        validatedPayload,
        "no-transition",
      );
      return false;
    }

    return this.executeTransition(
      event,
      transition,
      validatedPayload,
      this.createEnv(validatedPayload, undefined),
    );
  }

  readonly can = ((event: string, payload?: unknown): boolean => {
    if (this.stopped) return false;
    const stateDef = this.def.states[this.currentState];
    const transition = stateDef?.on?.[event];
    if (!transition) return false;
    const validatedPayload = this.parseEventPayload(event, payload);
    if (!transition.guard) return true;
    return Boolean(
      transition.guard(
        this.currentCtx,
        this.createEnv<any, undefined>(validatedPayload, undefined),
      ),
    );
  }) as MachineInstance<Ctx, keyof States & string, Events>["can"];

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
    this.lifetime.invalidate();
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

    const enterEpoch = this.lifetime.epoch;

    if (stateDef.enter) {
      stateDef.enter(this.currentCtx, env);
      if (this.stopped || !this.lifetime.isCurrent(enterEpoch)) return;
    }

    if (stateDef.redirect !== undefined) {
      const target =
        typeof stateDef.redirect === "function"
          ? (
              stateDef.redirect as (
                ctx: Ctx,
                env: MachineEnv<Props, any, any, Stores>,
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
        if (this.stopped || !this.lifetime.isCurrent(enterEpoch)) return;
      }
    }

    // An event sent by `enter` may leave this state again; settle it before
    // starting work that belongs to the state.
    this.queue.runAfterPending(() => {
      if (this.stopped || !this.lifetime.isCurrent(enterEpoch)) return;
      this.scheduleDelayedTransitions(stateDef, enterEpoch);
      this.startInvoke(stateDef, enterEpoch, env.event);
    });
  }

  private scheduleDelayedTransitions(
    stateDef: States[keyof States & string],
    enterEpoch: number,
  ): void {
    for (const [delayKey, transition] of Object.entries(stateDef.after ?? {})) {
      const delay = Number(delayKey);
      this.lifetime.schedule(delay, enterEpoch, () => {
        this.runWhileCurrent(enterEpoch, () =>
          this.executeTransition(
            `after:${delay}`,
            transition,
            undefined,
            this.createEnv(undefined, undefined),
          ),
        );
      });
    }
  }

  private startInvoke(
    stateDef: States[keyof States & string],
    enterEpoch: number,
    event: any,
  ): void {
    if (stateDef.invoke) {
      const invokeConfig = stateDef.invoke;
      const invokeEnv = this.createEnv(event, undefined);

      let resultPromise: Promise<unknown>;
      let cancelInvoke: (() => void) | undefined;
      try {
        if (typeof invokeConfig.run === "function") {
          resultPromise = Promise.resolve(
            invokeConfig.run(this.currentCtx, invokeEnv),
          );
        } else if (this.runEndpoint) {
          const started = this.runEndpoint(invokeConfig.run, {
            props: this.props,
            ctx: this.currentCtx,
            event,
          });
          resultPromise = started.promise;
          cancelInvoke = started.cancel;
        } else {
          resultPromise = runFallbackEndpoint(invokeConfig.run, {
            props: this.props,
            ctx: this.currentCtx,
            event,
          });
        }
      } catch (err) {
        resultPromise = Promise.reject(err);
      }

      if (cancelInvoke) {
        this.lifetime.onInvalidate(enterEpoch, cancelInvoke);
      }

      resultPromise.then(
        (data) => {
          this.runWhileCurrent(enterEpoch, () =>
            this.executeTransition(
              "invoke.done",
              invokeConfig.onDone,
              data,
              this.createEnv(data, undefined),
            ),
          );
        },
        (err) => {
          const error = normalizeError(err);
          this.runWhileCurrent(enterEpoch, () =>
            this.executeTransition(
              "invoke.error",
              invokeConfig.onError,
              error,
              this.createEnv(undefined, error),
            ),
          );
        },
      );
    }
  }

  private runWhileCurrent(epoch: number, task: () => void): void {
    this.queue.run(() => {
      if (this.stopped || !this.lifetime.isCurrent(epoch)) return;
      task();
    }, undefined);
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

    // Run user callbacks before changing anything, so that a throw leaves the
    // current state and its timers intact.
    const nextCtx = transition.assign
      ? mergeCtx(this.currentCtx, transition.assign(this.currentCtx, env))
      : this.currentCtx;
    if (isExternal) {
      this.def.states[prevState]?.exit?.(this.currentCtx, env);
      this.lifetime.invalidate();
    }

    this.currentCtx = nextCtx;
    this.currentState = targetState;
    this.traceLog.recordTransition(
      prevState,
      targetState,
      eventName,
      payload,
      this.currentCtx,
    );

    transition.effect?.(this.currentCtx, env);
    if (isExternal) {
      this.enterState(targetState, env);
    }

    this.notify();
    this.onTransition?.({ event: eventName, payload });
    return true;
  }
}

export function machine<
  Ctx extends Record<string, unknown>,
  Events extends EventsSchemaMap = Record<string, never>,
  StateName extends string = string,
  Props = Record<string, unknown>,
  Stores = Record<string, any>,
>(
  def: MachineDefinition<
    Ctx,
    Record<
      StateName,
      StateConfig<
        NoInfer<Ctx>,
        NoInfer<StateName>,
        Props,
        Stores,
        NoInfer<Events>
      >
    >,
    Props,
    Stores,
    Events
  >,
  options: MachineOptions<Props, Stores, Ctx> = {},
): MachineInstance<Ctx, StateName, Events> {
  return new StateMachineRuntime(def, options);
}
