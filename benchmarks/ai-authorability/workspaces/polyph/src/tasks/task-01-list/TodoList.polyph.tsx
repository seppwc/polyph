import { component, Each } from "polyph";
import { listTodos } from "../../shared/api";
import styles from "./TodoList.module.css";

export const TodoList = component("TodoList", {
  queries: {
    todos: listTodos.from(() => ({})),
  },
  events: { retry: null },
  initial: "loading",
  states: {
    loading: {
      invoke: {
        run: listTodos.from(() => ({})),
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
    <div class={styles.container}>
      {queries.todos.match({
        loading: () => (
          <p class={styles.status} role="status" aria-label="Loading todos...">
            Loading todos...
          </p>
        ),
        error: (err) => (
          <div class={styles.errorBox}>
            <p class={styles.alert} role="alert" aria-label={err.message}>
              {err.message}
            </p>
            <button
              class={styles.retryBtn}
              type="button"
              onClick={() => send("retry")}
            >
              Retry
            </button>
          </div>
        ),
        ready: (items) =>
          items.length === 0 ? (
            <p class={styles.status}>No todos yet.</p>
          ) : (
            <ul class={styles.list}>
              <Each items={items} key={(item) => item.id}>
                {(item) => (
                  <li class={styles.item}>
                    <span class={styles.title}>{item.title}</span>
                    <span class={styles.badge}>
                      {item.done ? "Done" : "Active"}
                    </span>
                  </li>
                )}
              </Each>
            </ul>
          ),
      })}
    </div>
  ),
  examples: [
    {
      name: "shows loading status while fetching todos",
      mocks: new Map([[listTodos, () => new Promise(() => {})]]),
      expect: {
        state: "loading",
        a11y: [{ role: "status", name: "Loading todos...", exists: true }],
      },
    },
    {
      name: "shows error alert and retry button when listTodos fails",
      mocks: new Map([
        [
          listTodos,
          () => {
            throw new Error("Failed to load todos");
          },
        ],
      ]),
      expect: {
        state: "error",
        a11y: [
          { role: "alert", name: "Failed to load todos" },
          { role: "button", name: "Retry" },
        ],
      },
    },
    {
      name: "renders empty message when there are no todos",
      mocks: new Map([[listTodos, []]]),
      expect: {
        state: "ready",
        a11y: [{ role: "list", exists: false }],
      },
    },
    {
      name: "renders todo items when ready",
      mocks: new Map([
        [
          listTodos,
          [
            { id: "1", title: "Buy milk", done: false },
            { id: "2", title: "Write tests", done: true },
          ],
        ],
      ]),
      expect: {
        state: "ready",
        a11y: [{ role: "list", exists: true }],
      },
    },
  ],
});
