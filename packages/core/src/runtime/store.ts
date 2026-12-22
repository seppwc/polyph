import { createContext, onCleanup, useContext, type JSX } from "solid-js";
import {
  machine,
  type MachineInstance,
  type MachineNav,
  type StateConfig,
  type TraceEvent,
} from "@polyph/machine";
import { MountRegistryContext } from "./component";

export interface StoreStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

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

const STORAGE_PREFIX = "polyph:store:";

export class StoreEventBus {
  private readonly listenersByEvent = new Map<
    string,
    Set<(payload?: unknown) => void>
  >();

  subscribe(
    qualifiedEvent: string,
    listener: (payload?: unknown) => void,
  ): () => void {
    let listeners = this.listenersByEvent.get(qualifiedEvent);
    if (!listeners) {
      listeners = new Set();
      this.listenersByEvent.set(qualifiedEvent, listeners);
    }
    listeners.add(listener);
    return () => {
      const current = this.listenersByEvent.get(qualifiedEvent);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.listenersByEvent.delete(qualifiedEvent);
      }
    };
  }

  publish(storeName: string, eventName: string, payload?: unknown): void {
    const qualifiedEvent = `${storeName}.${eventName}`;
    const listeners = this.listenersByEvent.get(qualifiedEvent);
    if (!listeners || listeners.size === 0) return;
    for (const listener of Array.from(listeners)) {
      listener(payload);
    }
  }
}

const defaultStoreEventBus = new StoreEventBus();

function getDefaultStorage(): StoreStorageAdapter | undefined {
  try {
    if (
      typeof globalThis !== "undefined" &&
      "localStorage" in globalThis &&
      globalThis.localStorage
    ) {
      return globalThis.localStorage;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function readPersistedCtx<Ctx extends Record<string, unknown>>(
  storage: StoreStorageAdapter | undefined,
  storageKey: string,
  persistKeys: ReadonlyArray<keyof Ctx & string> | undefined,
  baseCtx: Ctx,
): Ctx {
  if (!storage || !persistKeys || persistKeys.length === 0) {
    return baseCtx;
  }
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return baseCtx;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return baseCtx;
    }
    const record = parsed as Record<string, unknown>;
    const hydrated: Record<string, unknown> = { ...baseCtx };
    for (const key of persistKeys) {
      if (Object.prototype.hasOwnProperty.call(record, key)) {
        hydrated[key] = record[key];
      }
    }
    return hydrated as Ctx;
  } catch {
    return baseCtx;
  }
}

function writePersistedCtx<Ctx extends Record<string, unknown>>(
  storage: StoreStorageAdapter | undefined,
  storageKey: string,
  persistKeys: ReadonlyArray<keyof Ctx & string> | undefined,
  ctx: Ctx,
): void {
  if (!storage || !persistKeys || persistKeys.length === 0) {
    return;
  }
  try {
    const payload: Record<string, unknown> = {};
    for (const key of persistKeys) {
      payload[key] = ctx[key];
    }
    storage.setItem(storageKey, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / security errors.
  }
}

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

export const ScopeContext = createContext<UsesMap>({});

export interface ScopeProps {
  readonly stores: UsesMap;
  readonly children?: JSX.Element;
}

export function Scope(props: ScopeProps): JSX.Element {
  const parentOverrides = useContext(ScopeContext);
  const registry = useContext(MountRegistryContext);

  const merged: UsesMap = {
    ...parentOverrides,
    ...props.stores,
  };

  if (registry?.registerStore) {
    const unsubs: Array<() => void> = [];
    for (const storeInst of Object.values(props.stores)) {
      unsubs.push(registry.registerStore(storeInst));
    }
    onCleanup(() => {
      for (const unsub of unsubs) {
        unsub();
      }
    });
  }

  return ScopeContext.Provider({
    value: merged,
    get children() {
      return props.children;
    },
  });
}
