import { component, store } from "polyph";

const sharedStates = { saving: {} };

export const ValidTargets = component("ValidTargets", {
  events: { save: null },
  initial: "idle",
  states: {
    idle: { on: { save: { to: "saving" } } },
    ...sharedStates,
  },
  view: ({ state }) => <p>{state}</p>,
});

export const Session = store("Session", {
  events: { login: null },
  initial: "guest",
  ctx: {},
  states: { guest: { on: { login: { to: "member" } } }, member: {} },
});
