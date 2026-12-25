import {
  machine,
  type MachineDefinition,
  type MachineOptions,
  type TraceEvent,
} from "@polyph/machine";
import type { TaskRunner } from "./tasks";
import { createSignalMachineBridge } from "../store/signal-machine-bridge";

/** What a component's view and its mount record need to know about its state. */
export interface ComponentBehavior {
  /** Reactive values and senders for the view. */
  readonly view: {
    readonly state: any;
    readonly ctx: any;
    readonly send: (event: any, payload?: any) => boolean;
    readonly can: (event: any, payload?: any) => boolean;
  };
  readonly snapshot: () => {
    readonly state: string | null;
    readonly ctx: Record<string, unknown>;
  };
  readonly trace: () => ReadonlyArray<TraceEvent<any, any>>;
  readonly send: (event: string, payload?: unknown) => boolean;
  /** Reports each new state, but not transitions that keep the state. */
  readonly onStateChange: (listener: (state: string) => void) => void;
  readonly dispose: () => void;
}

export const STATELESS_BEHAVIOR: ComponentBehavior = {
  view: { state: undefined, ctx: {}, send: () => false, can: () => false },
  snapshot: () => ({ state: null, ctx: {} }),
  trace: () => [],
  send: () => false,
  onStateChange: () => {},
  dispose: () => {},
};

export function createMachineBehavior(
  definition: MachineDefinition<any, any, any, any, any>,
  options: MachineOptions<any, any, any>,
  isDisposed: () => boolean,
): ComponentBehavior {
  const instance = machine<any, any, any, any, any>(definition, options);
  const bridge = createSignalMachineBridge<any, string, any>(
    instance,
    isDisposed,
  );
  return {
    view: bridge,
    snapshot: () => instance.snapshot(),
    trace: () => instance.trace(),
    send: (event, payload) =>
      (instance.send as (event: string, payload?: unknown) => boolean)(
        event,
        payload,
      ),
    onStateChange(listener) {
      let previousState = instance.state;
      instance.subscribe(({ state }) => {
        if (state === previousState) return;
        previousState = state;
        listener(state);
      });
    },
    dispose() {
      bridge.dispose();
      instance.stop();
    },
  };
}

/** Sends the events that have a task to it, and all others to the machine. */
export function withTasks(
  behavior: ComponentBehavior,
  tasks: TaskRunner,
): ComponentBehavior {
  const { view } = behavior;
  return {
    ...behavior,
    view: {
      get state() {
        return view.state;
      },
      ctx: view.ctx,
      send: (event, payload) =>
        tasks.has(event) ? tasks.start(event, payload) : view.send(event, payload),
      can: (event, payload) =>
        tasks.has(event) ? tasks.can(event, payload) : view.can(event, payload),
    },
    send: (event, payload) =>
      tasks.has(event)
        ? tasks.start(event, payload)
        : behavior.send(event, payload),
  };
}
