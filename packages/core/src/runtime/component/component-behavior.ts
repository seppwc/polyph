import {
  machine,
  type MachineDefinition,
  type MachineOptions,
  type TraceEvent,
} from "@polyph/machine";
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
  readonly dispose: () => void;
}

export const STATELESS_BEHAVIOR: ComponentBehavior = {
  view: { state: undefined, ctx: {}, send: () => false, can: () => false },
  snapshot: () => ({ state: null, ctx: {} }),
  trace: () => [],
  send: () => false,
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
    dispose() {
      bridge.dispose();
      instance.stop();
    },
  };
}
