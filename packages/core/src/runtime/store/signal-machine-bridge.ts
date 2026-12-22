import { createSignal } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import type { MachineInstance, MachineSnapshot } from "@polyph/machine";
import { scheduleUpdate } from "../mount/scheduler";

export interface SignalMachineBridge<
  Ctx extends Record<string, unknown>,
  StateName extends string,
  EventName extends string,
> {
  readonly state: StateName;
  readonly ctx: Ctx;
  readonly send: (event: EventName | (string & {}), payload?: unknown) => boolean;
  readonly on: (event: EventName | (string & {})) => (payload?: unknown) => void;
  readonly can: (event: EventName | (string & {}), payload?: unknown) => boolean;
  readonly dispose: () => void;
}

function clonePlain<T extends Record<string, unknown>>(obj: T): T {
  return { ...obj };
}

export function createSignalMachineBridge<
  Ctx extends Record<string, unknown>,
  StateName extends string,
  EventName extends string,
>(
  instance: MachineInstance<Ctx, StateName, EventName>,
  isDisposed: () => boolean,
): SignalMachineBridge<Ctx, StateName, EventName> {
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
    send: (event, payload) => instance.send(event, payload),
    on: (event) => instance.on(event),
    can: (event, payload) => {
      canTick();
      return instance.can(event, payload);
    },
    dispose: unsubscribe,
  };
}
