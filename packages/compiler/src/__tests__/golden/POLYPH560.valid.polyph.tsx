import { component, Each } from "@polyph/core";

export const ValidPolyphHabits = component("ValidPolyphHabits", {
  initial: "idle",
  ctx: { items: [{ id: "1", label: "First" }] },
  states: {
    idle: {
      on: {
        refresh: {
          to: "idle",
          guard: (ctx) => ctx.items.length > 0,
          assign: (ctx) => ({ items: ctx.items }),
        },
      },
    },
  },
  view: ({ ctx, on }) => (
    <div>
      <button onClick={on("refresh")}>Refresh</button>
      <ul>
        <Each items={ctx.items} key={(item) => item.id}>
          {(item) => <li>{item.label}</li>}
        </Each>
      </ul>
    </div>
  ),
});
