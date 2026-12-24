import { createSignal } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import type {
  EventSendArgs,
  EventsSchemaMap,
  MachineInstance,
  MachineSnapshot,
} from "@polyph/machine";
import { scheduleUpdate } from "../mount/scheduler";

export interface SignalMachineBridge<
  Ctx extends Record<string, unknown>,
  StateName extends string,
  Events extends EventsSchemaMap | string = EventsSchemaMap,
> {
  readonly state: StateName;
  readonly ctx: Ctx;
  readonly send: [Events] extends [string]
    ? (event: Events | (string & {}), payload?: unknown) => boolean
    : <K extends keyof Events & string>(
        event: K,
        ...args: EventSendArgs<Extract<Events, EventsSchemaMap>, K>
      ) => boolean;
  readonly can: [Events] extends [string]
    ? (event: Events | (string & {}), payload?: unknown) => boolean
    : <K extends keyof Events & string>(
        event: K,
        ...args: EventSendArgs<Extract<Events, EventsSchemaMap>, K>
      ) => boolean;
  readonly dispose: () => void;
}

function clonePlain<T extends Record<string, unknown>>(obj: T): T {
  return { ...obj };
}

export function createSignalMachineBridge<
  Ctx extends Record<string, unknown>,
  StateName extends string,
  Events extends EventsSchemaMap | string = EventsSchemaMap,
>(
  instance: MachineInstance<Ctx, StateName, Events>,
  isDisposed: () => boolean,
): SignalMachineBridge<Ctx, StateName, Events> {
  const [stateSig, setStateSig] = createSignal<StateName>(instance.state);
  const [ctxStore, setCtxStore] = createStore<Ctx>(clonePlain(instance.ctx));
  const [canTick, setCanTick] = createSignal(0);

  const unsubscribe = instance.subscribe(
    (snap: MachineSnapshot<Ctx, StateName>) => {
      scheduleUpdate(() => {
        if (isDisposed()) return;
        setStateSig(() => snap.state);
        setCtxStore(reconcile(snap.ctx));
        setCanTick((n) => n + 1);
      });
    },
  );

  return {
    get state() {
      return stateSig();
    },
    ctx: ctxStore,
    send: ((event: any, ...args: any[]) =>
      (instance.send as (...a: any[]) => boolean)(event, ...args)) as SignalMachineBridge<
      Ctx,
      StateName,
      Events
    >["send"],
    can: ((event: any, ...args: any[]) => {
      canTick();
      return (instance.can as (...a: any[]) => boolean)(event, ...args);
    }) as SignalMachineBridge<Ctx, StateName, Events>["can"],
    dispose: unsubscribe,
  };
}
