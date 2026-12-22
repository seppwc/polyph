import { component } from "@polyph/core";

export const ValidSend = component("ValidSend", {
  initial: "idle",
  states: {
    idle: {
      on: {
        inc: {},
      },
    },
  },
  view: ({ on, send }) => (
    <div>
      <button onClick={on("inc")}>On</button>
      <button onClick={() => send("inc")}>Send</button>
    </div>
  ),
});
