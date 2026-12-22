import {
  machine,
  type MachineInstance,
  type MachineNav,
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
  States extends Record<
    string,
    StateConfig<Ctx, string, Record<string, never>>
  > = Record<string, StateConfig<Ctx, string, Record<string, never>>>,
> {
  readonly initial: keyof States & string;
  readonly ctx: Ctx | (() => Ctx);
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

type ExtractEvents<States> = {
  [S in keyof States]: States[S] extends { on?: infer On }
    ? On extends Record<string, unknown>
      ? keyof On & string
      : never
    : never;
}[keyof States];

export interface StoreInstance<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  StateName extends string = string,
  EventName extends string = string,
> extends MachineInstance<Ctx, StateName, EventName> {
  readonly name: string;
}

export type UsesMap = Record<string, StoreInstance<any, any, any>>;

export function store<
  Ctx extends Record<string, unknown>,
  States extends Record<
    string,
    StateConfig<Ctx, string, Record<string, never>>
  >,
>(
  name: string,
  def: StoreDefinition<Ctx, States>,
  options: StoreOptions = {},
): StoreInstance<Ctx, keyof States & string, ExtractEvents<States>> {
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

  const m = machine<Ctx, States, Record<string, never>>(
    {
      initial: def.initial,
      ctx: hydratedCtx,
      states: def.states,
    },
    {
      nav: options.nav,
      maxTraceLength: options.maxTraceLength,
      onTrace: (ev) => {
        options.onTrace?.(ev);
        if (ev.type === "transition" && !ev.event.includes(".")) {
          bus.publish(name, ev.event, ev.payload);
        }
      },
    },
  );

  let unsubPersist: (() => void) | undefined;
  if (def.persist && def.persist.length > 0) {
    const persistKeys = def.persist;
    let prevCtx = m.ctx;
    unsubPersist = m.subscribe((snap) => {
      if (!Object.is(prevCtx, snap.ctx)) {
        prevCtx = snap.ctx;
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
            m.send(eventKey, payload);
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
    send: (event, payload) => m.send(event, payload),
    on: (event) => m.on(event),
    can: (event, payload) => m.can(event, payload),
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
