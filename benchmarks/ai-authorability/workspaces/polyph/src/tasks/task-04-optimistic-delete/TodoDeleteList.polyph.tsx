import { component, Each, t, type ExampleEndpoint, type ExampleMockValue } from "polyph";
import { deleteTodo, listTodos } from "../../shared/api";
import styles from "./TodoDeleteList.module.css";

export const TodoDeleteList = component("TodoDeleteList", {
  queries: {
    todos: listTodos.from(() => ({})),
  },
  events: { delete: t.string(), retry: null },
  initial: "loading",
  ctx: {
    pendingDeleteId: null as string | null,
    error: null as string | null,
  },
  states: {
    loading: {
      invoke: {
        run: listTodos.from(() => ({})),
        onDone: { to: "idle" },
        onError: { to: "error" },
      },
      on: {
        delete: {
          to: "deleting",
          guard: (_, env) =>
            typeof env.event === "string" && env.event.length > 0,
          assign: (_, env) => ({
            pendingDeleteId: String(env.event),
            error: null,
          }),
        },
      },
    },
    error: {
      on: {
        retry: { to: "loading" },
      },
    },
    idle: {
      on: {
        delete: {
          to: "deleting",
          guard: (_, env) =>
            typeof env.event === "string" && env.event.length > 0,
          assign: (_, env) => ({
            pendingDeleteId: String(env.event),
            error: null,
          }),
        },
      },
    },
    deleting: {
      invoke: {
        run: deleteTodo.from(({ ctx }) => ({ id: ctx.pendingDeleteId! })),
        onDone: {
          to: "idle",
          assign: () => ({ pendingDeleteId: null, error: null }),
        },
        onError: {
          to: "idle",
          assign: (_, env) => ({
            pendingDeleteId: null,
            error: env.error.message,
          }),
        },
      },
    },
  },
  contract: {
    never: [
      (snap) => snap.state === "deleting" && snap.ctx.pendingDeleteId === null,
    ],
  },
  view: (v) => (
    <div class={styles.container}>
      {v.ctx.error ? (
        <p class={styles.alert} role="alert" aria-label={v.ctx.error}>
          {v.ctx.error}
        </p>
      ) : null}

      {v.queries.todos.match({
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
              onClick={() => v.send("retry")}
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
                    <button
                      class={styles.deleteBtn}
                      type="button"
                      disabled={v.state === "deleting"}
                      aria-label={`Delete ${item.title}`}
                      onClick={() => v.send("delete", item.id)}
                    >
                      Delete
                    </button>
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
      mocks: new Map<ExampleEndpoint, ExampleMockValue>([[listTodos, () => new Promise(() => {})]]),
      expect: {
        state: "loading",
        a11y: [{ role: "status", name: "Loading todos...", exists: true }],
      },
    },
    {
      name: "shows error alert and retry button when listTodos fails",
      mocks: new Map<ExampleEndpoint, ExampleMockValue>([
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
      name: "optimistically removes item when delete succeeds",
      mocks: (() => {
        let items = [
          { id: "1", title: "Remove me", done: false },
          { id: "2", title: "Keep me", done: false },
        ];
        return new Map<ExampleEndpoint, ExampleMockValue>([
          [listTodos, () => items],
          [
            deleteTodo,
            ({ id }: { id: string }) => {
              items = items.filter((item) => item.id !== id);
              return { deletedId: id };
            },
          ],
        ]);
      })(),
      steps: [{ click: { role: "button", name: "Delete Remove me" } }],
      expect: {
        state: "idle",
        ctx: { pendingDeleteId: null, error: null },
        a11y: [
          { role: "button", name: "Delete Keep me", exists: true },
        ],
      },
    },
    {
      name: "rolls back item and shows alert when deleteTodo fails",
      mocks: new Map<ExampleEndpoint, ExampleMockValue>([
        [listTodos, [{ id: "1", title: "Keep me", done: false }]],
        [
          deleteTodo,
          () => {
            throw new Error("Delete failed");
          },
        ],
      ]),
      steps: [{ click: { role: "button", name: "Delete Keep me" } }],
      expect: {
        state: "idle",
        ctx: { pendingDeleteId: null, error: "Delete failed" },
        a11y: [
          { role: "alert", name: "Delete failed" },
          { role: "button", name: "Delete Keep me", exists: true },
        ],
      },
    },
  ],
});
