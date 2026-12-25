import { batch, createSignal, untrack } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import type {
  EventSendArgs,
  EventsSchemaMap,
  MachineInstance,
  MachineSnapshot,
} from "@polyph/machine";
import { cloneReconcilable } from "../reactivity/reconcilable";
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
  /** Applies a change that is still waiting for the next flush. */
  readonly applyPending: () => void;
  readonly dispose: () => void;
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
  const [ctxStore, setCtxStore] = createStore<Ctx>(
    untrack(() => cloneReconcilable(instance.ctx)),
  );
  const [canTick, setCanTick] = createSignal(0);

  let pendingSnapshot: MachineSnapshot<Ctx, StateName> | undefined;

  const applyPending = (): void => {
    const snapshot = pendingSnapshot;
    if (!snapshot || isDisposed()) return;
    pendingSnapshot = undefined;
    batch(() => {
      setStateSig(() => snapshot.state);
      setCtxStore(reconcile(cloneReconcilable(snapshot.ctx)));
      setCanTick((tick) => tick + 1);
    });
  };

  const unsubscribe = instance.subscribe((snapshot) => {
    pendingSnapshot = snapshot;
    scheduleUpdate(applyPending);
  });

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
    applyPending,
    dispose: unsubscribe,
  };
}
