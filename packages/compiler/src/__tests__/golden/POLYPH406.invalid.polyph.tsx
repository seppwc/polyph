import { component } from "polyph";

export const InvalidSend = component("InvalidSend", {
  initial: "idle",
  states: {
    idle: {
      on: {
        inc: {},
      },
    },
  },
  view: ({ send }) => <button onClick={send("inc")}>Go</button>,
  events: { inc: null },
});
