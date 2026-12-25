import { component, query, t } from "polyph";

const removeTodo = query.write({
  args: t.string(),
  returns: t.string(),
  run: async (id) => id,
});

export const TaskAndTransition = component("TaskAndTransition", {
  events: { remove: t.string() },
  initial: "idle",
  states: { idle: { on: { remove: {} } } },
  tasks: { remove: { run: removeTodo.from(({ event }) => event) } },
  view: ({ tasks }) => <p>{tasks.remove.pending() ? "Removing" : ""}</p>,
});
