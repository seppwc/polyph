import { component, defineApi, t } from "@polyph/core";

const saveTodo = defineApi.write({
  args: t.object({ title: t.string() }),
  returns: t.object({ ok: t.boolean() }),
  run: async () => ({ ok: true }),
});

export const ValidTodoForm = component("ValidTodoForm", {
  initial: "idle",
  ctx: { title: "", error: null as string | null },
  states: {
    idle: {
      on: {
        submit: { to: "saving" },
      },
    },
    saving: {
      invoke: {
        src: (ctx) => saveTodo.run({ title: ctx.title }),
        onDone: { to: "idle" },
        onError: {
          to: "idle",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
  },
  view: ({ on }) => (
    <form onSubmit={on("submit")}>
      <button type="submit">Save</button>
    </form>
  ),
});
