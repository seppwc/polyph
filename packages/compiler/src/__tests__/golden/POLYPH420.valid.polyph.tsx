import { component, Each } from "polyph";

const IS_DEBUG = false;

export const LiveValues = component("LiveValues", {
  initial: "idle",
  events: { pick: null },
  ctx: { items: ["a"], count: 1 },
  states: { idle: { on: { pick: {} } } },
  view: ({ ctx, state, send }) => {
    if (state !== "idle") return <p>Busy</p>;
    if (ctx.count > 5) {
      const extra = ctx.count - 5;
      return <p>{extra}</p>;
    }
    let prefix = "Item";
    if (IS_DEBUG) prefix = "Debug";
    const { items } = ctx;
    const label = state === "idle" ? "Save" : "Saving";
    const pick = () => {
      let count = ctx.count;
      count += 1;
      if (ctx.count < count) send("pick");
    };
    return (
      <Each items={items} key={(item) => item}>
        {(item) => <button onClick={pick}>{prefix}{item}{label}</button>}
      </Each>
    );
  },
});
