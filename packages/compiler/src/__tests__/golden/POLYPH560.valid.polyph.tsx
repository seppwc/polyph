import { component, Each } from "polyph";

export const ValidPolyphHabits = component("ValidPolyphHabits", {
  initial: "idle",
  ctx: { items: [{ id: "1", label: "First" }] },
  events: { refresh: null },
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
  view: ({ ctx, send }) => (
    <div>
      <button onClick={() => send("refresh")}>Refresh</button>
      <ul>
        <Each items={ctx.items} key={(item) => item.id}>
          {(item) => <li>{item.label}</li>}
        </Each>
      </ul>
    </div>
  ),
});
