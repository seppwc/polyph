import { component, Each } from "polyph";

export const StaleValues = component("StaleValues", {
  initial: "idle",
  ctx: { items: ["a"], count: 1 },
  states: { idle: {} },
  view: ({ ctx, state, ...rest }) => {
    let label = "Save";
    if (state === "idle") label = "Saving";
    let total = ctx.count * 2;
    total = ctx.count;
    const { count, ...others } = ctx;
    switch (state) {
      case "idle":
        break;
    }
    for (const item of ctx.items) console.log(item);
    return (
      <Each items={ctx.items} key={(item) => item}>
        {(item) => {
          let title = item.trim();
          return <p>{title}{label}{total}{count}{others.items}{rest.props}</p>;
        }}
      </Each>
    );
  },
});
