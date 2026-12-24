import { createContext, useEffect } from "react";
import { component } from "polyph";

const ThemeContext = createContext("light");

export const InvalidHabits = component("InvalidHabits", {
  initial: "idle",
  context: { items: ["a"] },
  states: {
    idle: {
      services: {
        load: async () => [],
      },
      on: {
        go: {
          cond: () => true,
          target: "idle",
        },
      },
    },
  },
  view: ({ ctx }) => {
    useEffect(() => {}, []);
    setState({ count: 1 });
    return (
      <ul>
        {ctx.items.map((item) => (
          <li>{item}</li>
        ))}
      </ul>
    );
  },
  events: { go: null },
});
