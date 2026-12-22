import { component, defineApi, query, t } from "@polyph/core";

const listTodos = defineApi.read({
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
  view: () => {
    const todos = query(listTodos, {});
    return todos.match({
      loading: () => <p>Loading</p>,
      error: (err, retry) => <button onClick={retry}>{err.message}</button>,
      ready: (items) => <p>{items.length}</p>,
    });
  },
});
