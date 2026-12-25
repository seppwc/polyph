import { component, Each, t } from "polyph";
import { searchItems } from "../../shared/api";
import styles from "./SearchableList.module.css";

export const SearchableList = component("SearchableList", {
  queries: {
    items: searchItems.from(({ ctx }) => ({ q: ctx.q, status: ctx.status })),
  },
  events: { setQuery: t.string(), clear: null, setStatus: t.string(), retry: null },
  initial: "loading",
  ctx: {
    q: "",
    status: "all" as "all" | "open" | "closed",
  },
  states: {
    loading: {
      invoke: {
        run: searchItems.from(({ ctx }) => ({ q: ctx.q, status: ctx.status })),
        onDone: { to: "ready" },
        onError: { to: "error" },
      },
      on: {
        setQuery: {
          to: "debouncing",
          assign: (_, env) => ({ q: String(env.event ?? "") }),
        },
        clear: {
          to: "loading",
          assign: () => ({ q: "" }),
        },
        setStatus: {
          to: "loading",
          assign: (_, env) => ({
            status: (env.event as "all" | "open" | "closed") ?? "all",
          }),
        },
      },
    },
    debouncing: {
      after: {
        200: { to: "loading" },
      },
      on: {
        setQuery: {
          to: "debouncing",
          assign: (_, env) => ({ q: String(env.event ?? "") }),
        },
        clear: {
          to: "loading",
          assign: () => ({ q: "" }),
        },
        setStatus: {
          to: "loading",
          assign: (_, env) => ({
            status: (env.event as "all" | "open" | "closed") ?? "all",
          }),
        },
      },
    },
    ready: {
      on: {
        setQuery: {
          to: "debouncing",
          assign: (_, env) => ({ q: String(env.event ?? "") }),
        },
        clear: {
          to: "loading",
          assign: () => ({ q: "" }),
        },
        setStatus: {
          to: "loading",
          assign: (_, env) => ({
            status: (env.event as "all" | "open" | "closed") ?? "all",
          }),
        },
      },
    },
    error: {
      on: {
        retry: { to: "loading" },
        setQuery: {
          to: "debouncing",
          assign: (_, env) => ({ q: String(env.event ?? "") }),
        },
        clear: {
          to: "loading",
          assign: () => ({ q: "" }),
        },
        setStatus: {
          to: "loading",
          assign: (_, env) => ({
            status: (env.event as "all" | "open" | "closed") ?? "all",
          }),
        },
      },
    },
  },
  view: ({ ctx, queries, send }) => (
    <div class={styles.container}>
      <div class={styles.searchBar}>
        <input
          class={styles.input}
          type="search"
          aria-label="Search items"
          value={ctx.q}
          onInput={(e) => send("setQuery", e.currentTarget.value)}
        />
        {ctx.q.length > 0 ? (
          <button
            class={styles.clearBtn}
            type="button"
            onClick={() => send("clear")}
          >
            Clear
          </button>
        ) : null}
      </div>

      <div class={styles.filters}>
        <button
          class={
            ctx.status === "all"
              ? `${styles.filterBtn} ${styles.filterBtnActive}`
              : styles.filterBtn
          }
          type="button"
          onClick={() => send("setStatus", "all")}
        >
          All
        </button>
        <button
          class={
            ctx.status === "open"
              ? `${styles.filterBtn} ${styles.filterBtnActive}`
              : styles.filterBtn
          }
          type="button"
          onClick={() => send("setStatus", "open")}
        >
          Open
        </button>
        <button
          class={
            ctx.status === "closed"
              ? `${styles.filterBtn} ${styles.filterBtnActive}`
              : styles.filterBtn
          }
          type="button"
          onClick={() => send("setStatus", "closed")}
        >
          Closed
        </button>
      </div>

      {queries.items.match({
        loading: () => (
          <p class={styles.status} role="status" aria-label="Searching...">
            Searching...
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
            <p class={styles.status}>No matching items.</p>
          ) : (
            <ul class={styles.list}>
              <Each items={items} key={(item) => item.id}>
                {(item) => (
                  <li class={styles.item}>
                    <span class={styles.title}>{item.title}</span>
                    <span class={styles.badge}>{item.status}</span>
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
      name: "shows loading status while searching",
      mocks: new Map([[searchItems, () => new Promise(() => {})]]),
      expect: {
        state: "loading",
        a11y: [{ role: "status", name: "Searching...", exists: true }],
      },
    },
    {
      name: "shows error alert and retry button when searchItems fails",
      mocks: new Map([
        [
          searchItems,
          () => {
            throw new Error("Search failed");
          },
        ],
      ]),
      expect: {
        state: "error",
        a11y: [
          { role: "alert", name: "Search failed" },
          { role: "button", name: "Retry" },
        ],
      },
    },
    {
      name: "renders matching items and filters by status",
      mocks: new Map([
        [
          searchItems,
          ({ status }: { q: string; status: string }) =>
            status === "open"
              ? [{ id: "1", title: "Open task", status: "open" as const }]
              : [
                  { id: "1", title: "Open task", status: "open" as const },
                  { id: "2", title: "Closed task", status: "closed" as const },
                ],
        ],
      ]),
      steps: [{ click: { role: "button", name: "Open" } }],
      expect: {
        state: "ready",
        ctx: { status: "open" },
        a11y: [{ role: "list", exists: true }],
      },
    },
  ],
});
