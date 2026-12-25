import { component } from "polyph";

export const InvalidTargets = component("InvalidTargets", {
  events: { save: null, reset: null },
  initial: "idel",
  states: {
    idle: { on: { save: { to: "savng" }, reset: { to: "elsewhere" } } },
    saving: {
      invoke: {
        run: async () => {},
        onDone: { to: "idle" },
        onError: { to: "failed" },
      },
      after: { 1000: { to: "timeout" } },
    },
  },
  view: ({ state }) => <p>{state}</p>,
});
