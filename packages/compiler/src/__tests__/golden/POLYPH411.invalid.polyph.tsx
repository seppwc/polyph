import { component } from "polyph";

export const InvalidUndeclaredEvents = component("InvalidUndeclaredEvents", {
  events: {
    cancel: null,
  },
  initial: "idle",
  states: {
    idle: {
      on: {
        save: {},
        cancel: {},
      },
    },
  },
  view: ({ send }) => (
    <button onClick={() => send("unknown")}>Go</button>
  ),
});
