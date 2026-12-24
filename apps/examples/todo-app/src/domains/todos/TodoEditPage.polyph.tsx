import { component, Link, t } from "polyph";
import { getTodo } from "./todos.api";
import { appRoutes } from "../../app/routes";
import { sharedStyles } from "../../app/styles";
import { TodoEditForm } from "./TodoEditForm.polyph";

export const TodoEditPage = component("TodoEditPage", {
  props: {
    id: t.string(),
  },
  queries: {
    todo: getTodo.from(({ props }) => ({ id: props.id })),
  },
  events: {
    retry: null,
  },
  initial: "loading",
  states: {
    loading: {
      invoke: {
        run: getTodo.from(({ props }) => ({ id: props.id })),
        onDone: { to: "ready" },
        onError: { to: "error" },
      },
    },
    ready: {},
    error: {
      on: {
        retry: { to: "loading" },
      },
    },
  },
  view: ({ queries, send }) => (
    <main class={`${sharedStyles.pageContainer} ${sharedStyles.pageContainerNarrow}`}>
      {queries.todo.match({
        loading: () => (
          <p class={sharedStyles.statusText} role="status" aria-label="Loading todo...">
            Loading todo...
          </p>
        ),
        error: (err) => (
          <div>
            <p class={sharedStyles.alert} role="alert" aria-label={err.message}>
              {err.message}
            </p>
            <div class={sharedStyles.formActions}>
              <button
                class={`${sharedStyles.button} ${sharedStyles.buttonPrimary}`}
                type="button"
                onClick={() => send("retry")}
              >
                Retry
              </button>
              <Link class={sharedStyles.button} to={appRoutes.todos()}>
                Back to Todos
              </Link>
            </div>
          </div>
        ),
        ready: (item) => <TodoEditForm todo={item} />,
      })}
    </main>
  ),
  examples: [
    {
      name: "shows loading state while fetching todo",
      props: { id: "1" },
      mocks: new Map([[getTodo, () => new Promise(() => {})]]),
      expect: {
        state: "loading",
        a11y: [{ role: "status", name: "Loading todo...", exists: true }],
      },
    },
    {
      name: "renders prefilled edit form when todo loads",
      props: { id: "1" },
      mocks: new Map([[getTodo, { id: "1", title: "Ship MVP", done: false }]]),
      expect: {
        state: "ready",
        a11y: [
          { role: "heading", name: "Edit Todo", level: 1 },
          { role: "button", name: "Save changes" },
        ],
      },
    },
    {
      name: "renders error alert and retry button when getTodo fails",
      props: { id: "missing" },
      mocks: new Map([
        [
          getTodo,
          () => {
            throw new Error("Todo not found");
          },
        ],
      ]),
      expect: {
        state: "error",
        a11y: [
          { role: "alert", name: "Todo not found" },
          { role: "button", name: "Retry" },
        ],
      },
    },
  ],
});
