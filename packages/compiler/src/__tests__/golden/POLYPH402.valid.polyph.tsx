import { component, query, t } from "polyph";

const saveTodo = query.write({
  args: t.object({ title: t.string() }),
  returns: t.object({ ok: t.boolean() }),
  run: async () => ({ ok: true }),
});

export const ValidTodoForm = component("ValidTodoForm", {
  initial: "idle",
  ctx: { title: "", error: null as string | null },
  events: { submit: null },
  states: {
    idle: {
      on: {
        submit: { to: "saving" },
      },
    },
    saving: {
      invoke: {
        run: saveTodo.from(({ ctx }) => ({ title: ctx.title })),
        onDone: { to: "idle" },
        onError: {
          to: "idle",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
  },
  view: ({ send }) => (
    <form onSubmit={() => send("submit")}>
      <button type="submit">Save</button>
    </form>
  ),
});
