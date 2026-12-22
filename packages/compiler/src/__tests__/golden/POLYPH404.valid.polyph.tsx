import { component } from "@polyph/core";

export const ValidCounter = component("ValidCounter", {
  initial: "idle",
  ctx: { count: 0, items: [] as string[] },
  states: {
    idle: {
      on: {
        inc: { assign: (ctx) => ({ count: ctx.count + 1 }) },
        add: { assign: (ctx) => ({ items: [...ctx.items, "item"] }) },
      },
    },
  },
  view: ({ ctx, on }) => (
    <button onClick={on("inc")}>{ctx.count}</button>
  ),
});
