import {
  machine,
  type EventsSchemaMap,
  type MachineInstance,
  type MachineNav,
  type MachineSnapshot,
  type StateConfig,
  type TraceEvent,
} from "@polyph/machine";
import {
  defaultStoreEventBus,
  type StoreEventBus,
} from "./store-event-bus";
import {
  STORAGE_PREFIX,
  getDefaultStorage,
  readPersistedCtx,
  writePersistedCtx,
  type StoreStorageAdapter,
} from "./store-persistence";

export type { StoreStorageAdapter } from "./store-persistence";
export { StoreEventBus } from "./store-event-bus";

export interface StoreDefinition<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  Events extends EventsSchemaMap = EventsSchemaMap,
  States extends Record<
    string,
    StateConfig<Ctx, string, Record<string, never>, Record<string, any>, Events>
  > = Record<
    string,
    StateConfig<Ctx, string, Record<string, never>, Record<string, any>, Events>
  >,
> {
  readonly initial: keyof States & string;
  readonly ctx: Ctx | (() => Ctx);
  readonly events?: Events;
  readonly persist?: ReadonlyArray<keyof Ctx & string>;
  readonly states: States;
}

export interface StoreOptions {
  readonly storage?: StoreStorageAdapter;
  readonly nav?: MachineNav;
  readonly bus?: StoreEventBus;
  readonly onTrace?: (event: TraceEvent<any, any>) => void;
  readonly maxTraceLength?: number;
}

export interface StoreInstance<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  StateName extends string = string,
  Events extends EventsSchemaMap | string = EventsSchemaMap,
> extends MachineInstance<Ctx, StateName, Events> {
  readonly name: string;
  readonly events: Events extends EventsSchemaMap
    ? Readonly<Events>
    : EventsSchemaMap;
}

export interface AnyStoreInstance {
  readonly name: string;
  readonly state: any;
  readonly ctx: any;
  readonly events?: EventsSchemaMap;
  send(...args: any[]): boolean;
  can(...args: any[]): boolean;
  snapshot(): MachineSnapshot<any, any>;
  trace(): ReadonlyArray<TraceEvent<any, any>>;
  subscribe(
    listener: (snapshot: MachineSnapshot<any, any>) => void,
  ): () => void;
  stop(): void;
}

export type StoresMap = Record<string, AnyStoreInstance>;

export function store<
  Ctx extends Record<string, unknown>,
  Events extends EventsSchemaMap = Record<string, never>,
  States extends Record<
    string,
    StateConfig<
      NoInfer<Ctx>,
      string,
      Record<string, never>,
      Record<string, any>,
      NoInfer<Events>
    >
  > = Record<
    string,
    StateConfig<
      NoInfer<Ctx>,
      string,
      Record<string, never>,
      Record<string, any>,
      NoInfer<Events>
    >
  >,
>(
  name: string,
  def: StoreDefinition<Ctx, Events, States>,
  options: StoreOptions = {},
): StoreInstance<Ctx, keyof States & string, Events> {
  if (!name || typeof name !== "string") {
    throw new Error("store(name, def) requires a non-empty store name");
  }

  const bus = options.bus ?? defaultStoreEventBus;
  const storage = options.storage ?? getDefaultStorage();
  const storageKey = `${STORAGE_PREFIX}${name}`;
  const rawInitialCtx =
    typeof def.ctx === "function" ? def.ctx() : { ...def.ctx };
  const hydratedCtx = readPersistedCtx(
    storage,
    storageKey,
    def.persist,
    rawInitialCtx,
  );

  const m = machine<
    Ctx,
    Events,
    States,
    Record<string, never>,
    Record<string, any>
  >(
    {
      initial: def.initial,
      ctx: hydratedCtx,
      events: def.events,
      states: def.states,
    },
    {
      nav: options.nav,
      maxTraceLength: options.maxTraceLength,
      onTrace: options.onTrace,
      onTransition: ({ event, payload }) => {
        if (!event.includes(".")) {
          bus.publish(name, event, payload);
        }
      },
    },
  );

  let unsubPersist: (() => void) | undefined;
  if (def.persist && def.persist.length > 0) {
    const persistKeys = def.persist;
    let prevCtx = m.ctx;
    unsubPersist = m.subscribe((snap) => {
      const persistedChanged = persistKeys.some(
        (key) => !Object.is(prevCtx[key], snap.ctx[key]),
      );
      prevCtx = snap.ctx;
      if (persistedChanged) {
        writePersistedCtx(storage, storageKey, persistKeys, snap.ctx);
      }
    });
  }

  // Subscribe to any cross-store events (`"OtherStore.event"`) declared in `states`.
  const busUnsubs: Array<() => void> = [];
  const subscribedEvents = new Set<string>();
  for (const stateDef of Object.values(def.states)) {
    if (!stateDef.on) continue;
    for (const eventKey of Object.keys(stateDef.on)) {
      if (eventKey.includes(".") && !subscribedEvents.has(eventKey)) {
        subscribedEvents.add(eventKey);
        busUnsubs.push(
          bus.subscribe(eventKey, (payload) => {
            (m.send as (event: string, payload?: unknown) => boolean)(
              eventKey,
              payload,
            );
          }),
        );
      }
    }
  }

  return {
    name,
    get state() {
      return m.state;
    },
    get ctx() {
      return m.ctx;
    },
    events: (def.events ?? {}) as StoreInstance<
      Ctx,
      keyof States & string,
      Events
    >["events"],
    send: ((event: any, ...args: any[]) =>
      (m.send as (...a: any[]) => boolean)(event, ...args)) as StoreInstance<
      Ctx,
      keyof States & string,
      Events
    >["send"],
    can: ((event: any, ...args: any[]) =>
      (m.can as (...a: any[]) => boolean)(event, ...args)) as StoreInstance<
      Ctx,
      keyof States & string,
      Events
    >["can"],
    snapshot: () => m.snapshot(),
    trace: () => m.trace(),
    subscribe: (listener) => m.subscribe(listener),
    stop: () => {
      unsubPersist?.();
      for (const unsub of busUnsubs) {
        unsub();
      }
      busUnsubs.length = 0;
      m.stop();
    },
  };
}
