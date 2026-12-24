import { component, Link, t } from "polyph";
import { defineStyles } from "vaporcss";
import { TodoSchema, updateTodo } from "./todos.api";
import { appRoutes } from "../../app/routes";
import { sharedStyles } from "../../app/styles";

const styles = defineStyles({
  checkboxField: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.5rem",
    fontSize: "0.9375rem",
    fontWeight: 500,
    cursor: "pointer",
  },
});

export const TodoEditForm = component("TodoEditForm", {
  props: {
    todo: TodoSchema,
    onSaved: t.event(TodoSchema),
  },
  events: {
    setTitle: t.string(),
    toggleDone: null,
    submit: null,
  },
  initial: "editing",
  ctx: (props) => ({
    title: props.todo.title,
    done: props.todo.done,
    error: null as string | null,
  }),
  states: {
    editing: {
      on: {
        setTitle: {
          assign: (_, env) => ({
            title: env.event,
            error: null,
          }),
        },
        toggleDone: {
          assign: (ctx) => ({
            done: !ctx.done,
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
        const updated = env.event as {
          id: string;
          title: string;
          done: boolean;
        };
        if (updated) {
          env.props.onSaved?.(updated);
        }
      },
      redirect: () => appRoutes.todos(),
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
  view: ({ ctx, state, send }) => (
    <section>
      <h1 class={sharedStyles.heading}>Edit Todo</h1>
      {ctx.error ? (
        <p class={sharedStyles.alert} role="alert" aria-label={ctx.error}>
          {ctx.error}
        </p>
      ) : null}
      <form
        class={sharedStyles.stackForm}
        onSubmit={(e) => {
          e.preventDefault();
          send("submit");
        }}
      >
        <label class={sharedStyles.field}>
          Title
          <input
            class={sharedStyles.input}
            type="text"
            aria-label="Title"
            value={ctx.title}
            onInput={(e) => send("setTitle", e.currentTarget.value)}
          />
        </label>
        <label class={styles.checkboxField}>
          <input
            type="checkbox"
            aria-label="Completed"
            checked={ctx.done}
            onChange={() => send("toggleDone")}
          />
          Completed
        </label>
        <div class={sharedStyles.formActions}>
          <button
            class={`${sharedStyles.button} ${sharedStyles.buttonPrimary}`}
            type="submit"
            disabled={state === "saving"}
          >
            {state === "saving" ? "Saving..." : "Save changes"}
          </button>
          <Link class={sharedStyles.button} to={appRoutes.todos()}>
            Cancel
          </Link>
        </div>
      </form>
    </section>
  ),
  examples: [
    {
      name: "prefills form from todo prop and saves updated todo",
      props: {
        todo: { id: "1", title: "Draft spec", done: false },
      },
      mocks: new Map([
        [updateTodo, { id: "1", title: "Final spec", done: true }],
      ]),
      steps: [
        { input: { role: "textbox", name: "Title" }, value: "Final spec" },
        { send: "toggleDone" },
        { click: { role: "button", name: "Save changes" } },
      ],
      expect: {
        state: "saved",
        ctx: { title: "Final spec", done: true, error: null },
        a11y: [{ role: "heading", name: "Edit Todo", level: 1 }],
      },
    },
    {
      name: "shows error alert when update fails",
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
      steps: [{ click: { role: "button", name: "Save changes" } }],
      expect: {
        state: "editing",
        ctx: { error: "Save failed" },
        a11y: [{ role: "alert", name: "Save failed" }],
      },
    },
  ],
});
