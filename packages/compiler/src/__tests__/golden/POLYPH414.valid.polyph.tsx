import { component } from "polyph";

export const HandledEvents = component("HandledEvents", {
  events: { save: null, cancel: null },
  initial: "idle",
  states: {
    idle: { on: { save: { to: "saving" } } },
    saving: { on: { cancel: { to: "idle" } } },
  },
  view: ({ state }) => <p>{state}</p>,
});
