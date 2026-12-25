import { component, machine } from "polyph";

export const ReachableStates = component("ReachableStates", {
  events: { next: null },
  initial: "idle",
  states: {
    idle: { on: { next: { to: "loading" } } },
    loading: {
      invoke: {
        run: async () => {},
        onDone: { to: "ready" },
        onError: { to: "failed" },
      },
    },
    ready: { after: { 1000: { to: "expired" } } },
    failed: {},
    expired: {},
  },
  view: ({ state }) => <p>{state}</p>,
});

const target: "b" = "b";

export const computedTarget = machine({
  events: { next: null },
  initial: "a",
  ctx: {},
  states: { a: { on: { next: { to: target } } }, b: {} },
});
