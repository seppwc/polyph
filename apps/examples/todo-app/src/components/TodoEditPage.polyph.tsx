import { component, Link, query, t } from "polyph";
import { getTodo } from "../api/todos";
import { appRoutes } from "../routes";
import { sharedStyles } from "../styles";
import { TodoEditForm } from "./TodoEditForm.polyph";

export const TodoEditPage = component("TodoEditPage", {
  props: {
    id: t.string(),
  },
  view: ({ props }) => {
    const todo = query(getTodo, { id: props.id });
    return (
      <main class={`${sharedStyles.pageContainer} ${sharedStyles.pageContainerNarrow}`}>
        {todo.match({
          loading: () => (
            <p class={sharedStyles.statusText} role="status" aria-label="Loading todo...">
              Loading todo...
            </p>
          ),
          error: (err, retry) => (
            <div>
              <p class={sharedStyles.alert} role="alert" aria-label={err.message}>
                {err.message}
              </p>
              <div class={sharedStyles.formActions}>
                <button
                  class={`${sharedStyles.button} ${sharedStyles.buttonPrimary}`}
                  type="button"
                  onClick={retry}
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
    );
  },
  examples: [
    {
      name: "shows loading state while fetching todo",
      props: { id: "1" },
      mocks: new Map([[getTodo, () => new Promise(() => {})]]),
      expect: {
        state: null,
        a11y: [{ role: "status", name: "Loading todo...", exists: true }],
      },
    },
    {
      name: "renders prefilled edit form when todo loads",
      props: { id: "1" },
      mocks: new Map([[getTodo, { id: "1", title: "Ship MVP", done: false }]]),
      expect: {
        state: null,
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
        state: null,
        a11y: [
          { role: "alert", name: "Todo not found" },
          { role: "button", name: "Retry" },
        ],
      },
    },
  ],
});
