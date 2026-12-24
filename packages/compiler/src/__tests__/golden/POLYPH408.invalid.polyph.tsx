import { component, query, t } from "polyph";

const listTodos = query.read({
  args: t.object({}),
  returns: t.array(t.string()),
  run: async () => [],
});

export const InvalidQueryCtx = component("InvalidQueryCtx", {
  initial: "idle",
  ctx: { todos: query(listTodos, {}) },
  states: {
    idle: {
      on: {
        refresh: {
          assign: () => {
            const q = query(listTodos, {});
            return { todos: q };
          },
        },
      },
    },
  },
  view: () => <div />,
  events: { refresh: null },
});
