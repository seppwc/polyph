import { component } from "polyph";

export const UnhandledEvent = component("UnhandledEvent", {
  events: { save: null, cancel: null },
  initial: "idle",
  states: { idle: { on: { save: {} } } },
  view: ({ send }) => <button onClick={() => send("cancel")}>Cancel</button>,
});
