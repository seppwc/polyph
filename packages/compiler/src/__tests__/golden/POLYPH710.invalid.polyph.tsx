import { query, store, t } from "polyph";

const listTodos = query.read({
  args: t.object({}),
  returns: t.array(t.string()),
  run: async () => [],
});

export const InvalidTodoStore = store("InvalidTodo", {
  initial: "idle",
  ctx: { todos: query(listTodos, {}) },
  states: {
    idle: {
      on: {
        sync: {
          assign: () => {
            const q = query(listTodos, {});
            return { todos: q };
          },
        },
      },
    },
  },
  events: { sync: null },
});
