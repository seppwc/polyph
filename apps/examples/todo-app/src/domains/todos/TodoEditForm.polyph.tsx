import { component, Link, mock, t } from "polyph";
import { defineStyles } from "vaporcss";
import {
  TodoChangesSchema,
  TodoSchema,
  updateTodo,
  type TodoChanges,
} from "./todos.api";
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
  events: { save: TodoChangesSchema },
  form: {
    submit: "save",
    initial: ({ todo }) => ({ title: todo.title, done: todo.done }),
  },
  initial: "editing",
  ctx: {
    changes: null as TodoChanges | null,
    error: null as string | null,
  },
  states: {
    editing: {
      on: {
        save: {
          to: "saving",
          assign: (_, { event }) => ({ changes: event, error: null }),
        },
      },
    },
    saving: {
      invoke: {
        run: updateTodo.from(({ ctx, props }) => ({
          id: props.todo.id,
          ...ctx.changes!,
        })),
        onDone: {
          to: "saved",
          effect: (_, { event, props }) => props.onSaved?.(event),
        },
        onError: {
          to: "editing",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    saved: {
      redirect: () => appRoutes.todos(),
    },
  },
  contract: {
    never: [
      (snap) => snap.state === "saving" && snap.ctx.error !== null,
      (snap) => snap.state === "saving" && snap.ctx.changes === null,
    ],
  },
  view: ({ ctx, form, state }) => (
    <section>
      <h1 class={sharedStyles.heading}>Edit Todo</h1>
      {ctx.error ? (
        <p class={sharedStyles.alert} role="alert" aria-label={ctx.error}>
          {ctx.error}
        </p>
      ) : null}
      <form class={sharedStyles.stackForm} {...form.props}>
        <label class={sharedStyles.field}>
          Title
          <input
            class={sharedStyles.input}
            type="text"
            aria-label="Title"
            {...form.field("title")}
          />
        </label>
        <p class={sharedStyles.alert} {...form.errorProps("title")} />
        <label class={styles.checkboxField}>
          <input
            type="checkbox"
            aria-label="Completed"
            {...form.field("done")}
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
      mocks: [mock(updateTodo, { id: "1", title: "Final spec", done: true })],
      steps: [
        { input: { role: "textbox", name: "Title" }, value: "Final spec" },
        { click: { role: "checkbox", name: "Completed" } },
        { click: { role: "button", name: "Save changes" } },
      ],
      expect: {
        state: "saved",
        ctx: { changes: { title: "Final spec", done: true }, error: null },
        a11y: [{ role: "heading", name: "Edit Todo", level: 1 }],
      },
    },
    {
      name: "shows error alert when update fails",
      props: {
        todo: { id: "1", title: "Draft spec", done: false },
      },
      mocks: [mock.error(updateTodo, "Save failed")],
      steps: [{ click: { role: "button", name: "Save changes" } }],
      expect: {
        state: "editing",
        ctx: { error: "Save failed" },
        a11y: [{ role: "alert", name: "Save failed" }],
      },
    },
  ],
});
