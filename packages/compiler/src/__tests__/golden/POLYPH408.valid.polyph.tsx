import { component, query, t } from "polyph";

const listTodos = query.read({
  args: t.object({}),
  returns: t.array(t.string()),
  run: async () => [],
});

export const ValidQueryView = component("ValidQueryView", {
  initial: "idle",
  ctx: { filter: "" },
  states: {
    idle: {},
  },
  queries: { todos: listTodos.from(() => ({})) },
  view: ({ queries }) =>
    queries.todos.match({
      loading: () => <p>Loading</p>,
      error: (err, retry) => <button onClick={retry}>{err.message}</button>,
      ready: (items) => <p>{items.length}</p>,
    }),
});
