import { component, defineApi, t } from "@polyph/core";

const saveTodo = defineApi.write({
  args: t.object({ title: t.string() }),
  returns: t.object({ ok: t.boolean() }),
  run: async () => ({ ok: true }),
});

export const InvalidTodoForm = component("InvalidTodoForm", {
  initial: "idle",
  ctx: { title: "" },
  states: {
    idle: {},
  },
  view: ({ ctx }) => {
    setTimeout(() => {}, 100);
    return (
      <button
        onClick={() => {
          saveTodo.run({ title: ctx.title });
        }}
      >
        Save
      </button>
    );
  },
});
