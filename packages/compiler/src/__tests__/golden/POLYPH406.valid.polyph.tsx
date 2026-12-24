import { component } from "polyph";

export const ValidSend = component("ValidSend", {
  initial: "idle",
  events: { inc: null },
  states: {
    idle: {
      on: {
        inc: {},
      },
    },
  },
  view: ({ send }) => (
    <div>
      <button onClick={() => send("inc")}>Send</button>
    </div>
  ),
});
