import { component } from "polyph";

export const UnreachableStates = component("UnreachableStates", {
  events: { next: null },
  initial: "idle",
  states: {
    idle: {},
    orphan: { on: { next: { to: "afterOrphan" } } },
    afterOrphan: {},
  },
  view: ({ state }) => <p>{state}</p>,
});
