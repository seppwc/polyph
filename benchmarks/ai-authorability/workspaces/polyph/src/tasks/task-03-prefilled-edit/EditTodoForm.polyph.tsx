import { component, t } from "polyph";
import { TodoSchema, updateTodo } from "../../shared/api";
import styles from "./EditTodoForm.module.css";

export const EditTodoForm = component("EditTodoForm", {
  props: {
    todo: TodoSchema,
    onSaved: t.event(TodoSchema),
  },
  events: { setTitle: t.string(), toggleDone: null, reset: null, submit: null },
  initial: "editing",
  ctx: (props): { title: string; done: boolean; error: string | null } => ({
    title: props.todo.title,
    done: props.todo.done,
    error: null,
  }),
  states: {
    editing: {
      on: {
        setTitle: {
          assign: (_, env) => ({
            title: String(env.event ?? ""),
            error: null,
          }),
        },
        toggleDone: {
          assign: (ctx) => ({
            done: !ctx.done,
            error: null,
          }),
        },
        reset: {
          assign: (_, env) => ({
            title: env.props.todo.title,
            done: env.props.todo.done,
            error: null,
          }),
        },
        submit: {
          to: "saving",
          guard: (ctx) => ctx.title.trim().length > 0,
          assign: () => ({ error: null }),
        },
      },
    },
    saving: {
      invoke: {
        run: updateTodo.from(({ ctx, props }) => ({
          id: props.todo.id,
          title: ctx.title.trim(),
          done: ctx.done,
        })),
        onDone: {
          to: "saved",
          assign: (_, env) => {
            const updated = env.event as {
              id: string;
              title: string;
              done: boolean;
            };
            return {
              title: updated.title,
              done: updated.done,
              error: null,
            };
          },
        },
        onError: {
          to: "editing",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    saved: {
      enter: (_, env) => {
        const updated = env.event as unknown as {
          id: string;
          title: string;
          done: boolean;
        };
        if (updated) {
          env.props.onSaved?.(updated);
        }
      },
      on: {
        setTitle: {
          to: "editing",
          assign: (_, env) => ({
            title: String(env.event ?? ""),
            error: null,
          }),
        },
        toggleDone: {
          to: "editing",
          assign: (ctx) => ({
            done: !ctx.done,
            error: null,
          }),
        },
        reset: {
          to: "editing",
          assign: (_, env) => ({
            title: env.props.todo.title,
            done: env.props.todo.done,
            error: null,
          }),
        },
      },
    },
  },
  contract: {
    never: [
      (snap) => snap.state === "saving" && snap.ctx.error !== null,
      (snap) =>
        snap.state === "saving" &&
        String(snap.ctx.title ?? "").trim().length === 0,
    ],
  },
  view: (v) => (
    <form
      class={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        v.send("submit");
      }}
    >
      {v.ctx.error ? (
        <p class={styles.alert} role="alert" aria-label={v.ctx.error}>
          {v.ctx.error}
        </p>
      ) : null}
      <label class={styles.field}>
        Todo title
        <input
          class={styles.input}
          type="text"
          aria-label="Todo title"
          disabled={v.state === "saving"}
          value={v.ctx.title}
          onInput={(e) => v.send("setTitle", e.currentTarget.value)}
        />
      </label>
      <label class={styles.checkboxLabel}>
        <input
          type="checkbox"
          aria-label="Completed"
          disabled={v.state === "saving"}
          checked={v.ctx.done}
          onChange={() => v.send("toggleDone")}
        />
        Completed
      </label>
      <div class={styles.actions}>
        <button
          class={styles.resetBtn}
          type="button"
          disabled={v.state === "saving"}
          onClick={() => v.send("reset")}
        >
          Reset
        </button>
        <button
          class={styles.submitBtn}
          type="submit"
          disabled={v.state === "saving" || v.ctx.title.trim().length === 0}
        >
          {v.state === "saving" ? "Saving..." : "Save"}
        </button>
      </div>
    </form>
  ),
  examples: [
    {
      name: "prefills from todo prop and saves changes",
      props: {
        todo: { id: "1", title: "Draft spec", done: false },
      },
      mocks: new Map([
        [updateTodo, { id: "1", title: "Final spec", done: true }],
      ]),
      steps: [
        { input: { role: "textbox", name: "Todo title" }, value: "Final spec" },
        { send: "toggleDone" },
        { click: { role: "button", name: "Save" } },
      ],
      expect: {
        state: "saved",
        ctx: { title: "Final spec", done: true, error: null },
      },
    },
    {
      name: "preserves draft edits and shows alert when updateTodo fails",
      props: {
        todo: { id: "1", title: "Draft spec", done: false },
      },
      mocks: new Map([
        [
          updateTodo,
          () => {
            throw new Error("Save failed");
          },
        ],
      ]),
      steps: [
        { input: { role: "textbox", name: "Todo title" }, value: "Edited draft" },
        { click: { role: "button", name: "Save" } },
      ],
      expect: {
        state: "editing",
        ctx: { title: "Edited draft", error: "Save failed" },
        a11y: [{ role: "alert", name: "Save failed" }],
      },
    },
    {
      name: "resets draft edits and clears error",
      props: {
        todo: { id: "1", title: "Draft spec", done: false },
      },
      steps: [
        { input: { role: "textbox", name: "Todo title" }, value: "Changed" },
        { send: "toggleDone" },
        { click: { role: "button", name: "Reset" } },
      ],
      expect: {
        state: "editing",
        ctx: { title: "Draft spec", done: false, error: null },
      },
    },
  ],
});
