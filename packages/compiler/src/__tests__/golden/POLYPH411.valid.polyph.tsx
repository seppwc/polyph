import { component, t } from "polyph";

export const ValidDeclaredEvents = component("ValidDeclaredEvents", {
  events: {
    save: t.object({ name: t.string() }),
    cancel: null,
  },
  initial: "idle",
  ctx: { name: "" },
  states: {
    idle: {
      on: {
        save: { assign: (_, env) => ({ name: env.event.name }) },
        cancel: {},
      },
    },
  },
  view: ({ send }) => (
    <div>
      <button onClick={() => send("save", { name: "Ada" })}>Save</button>
      <button onClick={() => send("cancel")}>Cancel</button>
    </div>
  ),
});
