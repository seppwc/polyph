import { component, t } from "polyph";
import { getTodo } from "../../shared/api";
import styles from "./TodoDetail.module.css";

export const TodoDetail = component("TodoDetail", {
  props: {
    id: t.string(),
  },
  queries: {
    todo: getTodo.from(({ props }) => ({ id: props.id })),
  },
  events: { retry: null },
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
    <div class={styles.container}>
      {queries.todo.match({
        loading: () => (
          <p class={styles.status} role="status" aria-label="Loading todo...">
            Loading todo...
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
        ready: (item) => (
          <article class={styles.article} aria-label={item.title}>
            <h1 class={styles.title}>{item.title}</h1>
            <p class={styles.notes}>{item.notes}</p>
            <span class={styles.badge}>
              {item.done ? "Completed" : "Pending"}
            </span>
          </article>
        ),
      })}
    </div>
  ),
  examples: [
    {
      name: "shows loading status while fetching todo detail",
      props: { id: "1" },
      mocks: new Map([[getTodo, () => new Promise(() => {})]]),
      expect: {
        state: "loading",
        a11y: [{ role: "status", name: "Loading todo...", exists: true }],
      },
    },
    {
      name: "shows error alert and retry button when getTodo fails",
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
    {
      name: "renders todo article when ready",
      props: { id: "1" },
      mocks: new Map([
        [
          getTodo,
          {
            id: "1",
            title: "Ship MVP",
            notes: "Verify all tests pass",
            done: true,
          },
        ],
      ]),
      expect: {
        state: "ready",
        a11y: [{ role: "heading", name: "Ship MVP", level: 1 }],
      },
    },
  ],
});
