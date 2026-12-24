import { component } from "polyph";

export const InvalidCounter = component("InvalidCounter", {
  initial: "idle",
  ctx: { count: 0, items: [] as string[] },
  states: {
    idle: {
      on: {
        inc: {
          assign: (ctx) => {
            ctx.count = 1;
            ctx.count++;
            ctx.items.push("x");
            return { count: ctx.count };
          },
        },
      },
    },
  },
  view: () => <div />,
  events: { inc: null },
});
