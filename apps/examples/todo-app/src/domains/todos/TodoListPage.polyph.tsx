import { component, Each, Link, t } from "polyph";
import { defineStyles } from "vaporcss";
import {
  createTodo,
  deleteTodo,
  listTodos,
  updateTodo,
  type Todo,
} from "./todos.api";
import { appRoutes } from "../../app/routes";
import { createSessionStore, SessionStore } from "../../shared/stores/session";
import { sharedStyles } from "../../app/styles";
import { PolyphLogo } from "../../shared/components/PolyphLogo.polyph";

const styles = defineStyles({
  headerBar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "1rem",
    marginBottom: "1.5rem",
    paddingBottom: "1.25rem",
    borderBottom: "1px solid #e7e5e4",
  },
  headerBrand: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
  },
  headerTitle: {
    margin: 0,
    fontSize: "1.25rem",
    fontWeight: 700,
    letterSpacing: "-0.02em",
    color: "#57534e",
  },
  headerMeta: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    fontSize: "0.875rem",
    color: "#78716c",
  },
  filterNav: {
    display: "flex",
    gap: "0.5rem",
    marginBottom: "1.25rem",
  },
  filterLink: {
    display: "inline-flex",
    alignItems: "center",
    padding: "0.4rem 0.9rem",
    border: "1px solid #e7e5e4",
    borderRadius: "999px",
    fontSize: "0.875rem",
    fontWeight: 600,
    color: "#57534e",
    textDecoration: "none",
    backgroundColor: "#fafaf9",
    transition: "background-color 0.15s ease, border-color 0.15s ease",
    "&:hover": {
      backgroundColor: "#f5f5f4",
      borderColor: "#d6d3d1",
    },
  },
  filterLinkActive: {
    borderColor: "#d97706",
    backgroundImage: "linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)",
    backgroundColor: "#f59e0b",
    color: "#1c1917",
    "&:hover": {
      backgroundImage: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
      borderColor: "#b45309",
    },
  },
  inlineForm: {
    display: "flex",
    gap: "0.625rem",
    marginBottom: "0.875rem",
  },
  inlineFormButton: {
    minWidth: "7rem",
    flexShrink: 0,
  },
  todoList: {
    listStyle: "none",
    margin: "1.25rem 0 0",
    padding: 0,
    borderTop: "1px solid #e7e5e4",
  },
  todoItem: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    padding: "0.75rem 0.25rem",
    borderBottom: "1px solid #f5f5f4",
  },
  toggleBtn: {
    width: "24px",
    height: "24px",
    padding: 0,
    borderRadius: "6px",
    border: "1.5px solid #d6d3d1",
    backgroundColor: "#ffffff",
    color: "#1c1917",
    fontSize: "0.75rem",
    fontWeight: 700,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    cursor: "pointer",
    transition: "background-color 0.15s ease, border-color 0.15s ease",
    "&:hover:not(:disabled)": {
      borderColor: "#f59e0b",
    },
  },
  toggleBtnDone: {
    borderColor: "#d97706",
    backgroundImage: "linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)",
    backgroundColor: "#f59e0b",
  },
  todoTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: "0.95rem",
    fontWeight: 500,
    color: "#1c1917",
  },
  todoTitleDone: {
    textDecoration: "line-through",
    color: "#a8a29e",
  },
  todoActions: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    flexShrink: 0,
  },
  actionBtn: {
    minWidth: "4.5rem",
    padding: "0.375rem 0.75rem",
    fontSize: "0.8125rem",
  },
});

export const TodoListPage = component("TodoListPage", {
  props: {
    search: t.default(
      t.object({
        filter: t.default(t.string(), "all"),
        q: t.default(t.string(), ""),
      }),
      { filter: "all", q: "" },
    ),
  },
  uses: { session: SessionStore },
  queries: {
    todos: listTodos,
    create: createTodo,
    update: updateTodo,
    remove: deleteTodo,
  },
  initial: "loading",
  ctx: (props) => ({
    newTitle: "",
    searchDraft: props.search.q,
    pendingTodo: null as Todo | null,
    pendingDeleteId: null as string | null,
    error: null as string | null,
  }),
  states: {
    loading: {
      invoke: {
        src: (_, env) =>
          env.queries.todos({
            filter: env.props.search.filter,
            q: env.props.search.q,
          }),
        onDone: { to: "idle" },
        onError: { to: "error" },
      },
      on: {
        logout: { to: "loggedOut" },
      },
    },
    error: {
      on: {
        retry: { to: "loading" },
        logout: { to: "loggedOut" },
      },
    },
    idle: {
      on: {
        setNewTitle: {
          assign: (_, env) => ({
            newTitle: String(env.event ?? ""),
            error: null,
          }),
        },
        setSearchDraft: {
          assign: (_, env) => ({
            searchDraft: String(env.event ?? ""),
          }),
        },
        applySearch: {
          to: "searching",
        },
        create: {
          to: "creating",
          guard: (ctx) => ctx.newTitle.trim().length > 0,
          assign: () => ({ error: null }),
        },
        toggle: {
          to: "toggling",
          guard: (_, env) => Boolean(env.event && typeof env.event === "object"),
          assign: (_, env) => ({
            pendingTodo: env.event as Todo,
            error: null,
          }),
        },
        delete: {
          to: "deleting",
          guard: (_, env) =>
            typeof env.event === "string" && env.event.length > 0,
          assign: (_, env) => ({
            pendingDeleteId: String(env.event),
            error: null,
          }),
        },
        logout: {
          to: "loggedOut",
        },
      },
    },
    searching: {
      enter: (ctx, env) => {
        env.nav?.go(
          appRoutes.todos({
            search: {
              filter: env.props.search.filter,
              q: ctx.searchDraft.trim(),
            },
          }),
        );
      },
      after: {
        0: { to: "loading" },
      },
    },
    creating: {
      invoke: {
        src: (ctx, env) => env.queries.create({ title: ctx.newTitle.trim() }),
        onDone: {
          to: "idle",
          assign: () => ({ newTitle: "", error: null }),
        },
        onError: {
          to: "idle",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    toggling: {
      invoke: {
        src: (ctx, env) => {
          const item = ctx.pendingTodo!;
          return env.queries.update({
            id: item.id,
            title: item.title,
            done: !item.done,
          });
        },
        onDone: {
          to: "idle",
          assign: () => ({ pendingTodo: null, error: null }),
        },
        onError: {
          to: "idle",
          assign: (_, env) => ({
            pendingTodo: null,
            error: env.error.message,
          }),
        },
      },
    },
    deleting: {
      invoke: {
        src: (ctx, env) =>
          env.queries.remove({
            id: ctx.pendingDeleteId!,
            filter: env.props.search.filter,
            q: env.props.search.q,
          }),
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
    loggedOut: {
      enter: (_, env) => {
        env.stores.session.send("logout");
        env.nav?.go(appRoutes.login());
      },
    },
  },
  contract: {
    never: [
      (snap) =>
        snap.state === "creating" &&
        String(snap.ctx.newTitle ?? "").trim().length === 0,
      (snap) => snap.state === "deleting" && snap.ctx.pendingDeleteId === null,
    ],
  },
  view: ({ ctx, props, stores, queries, state, send, on }) => {
    const isBusy =
      state === "creating" || state === "toggling" || state === "deleting";

    return (
      <main class={sharedStyles.pageContainer}>
        <header class={styles.headerBar}>
          <div class={styles.headerBrand}>
            <PolyphLogo />
            <h1 class={styles.headerTitle}>Todos</h1>
          </div>
          <div class={styles.headerMeta}>
            <span>
              {stores.session.ctx.email
                ? `Signed in as ${String(stores.session.ctx.email)}`
                : "Guest"}
            </span>
            <button class={sharedStyles.button} type="button" onClick={on("logout")}>
              Log out
            </button>
          </div>
        </header>

        <nav class={styles.filterNav} aria-label="Todo filters">
          <Link
            class={
              props.search.filter === "all"
                ? `${styles.filterLink} ${styles.filterLinkActive}`
                : styles.filterLink
            }
            to={appRoutes.todos({
              search: { filter: "all", q: props.search.q },
            })}
          >
            All
          </Link>
          <Link
            class={
              props.search.filter === "active"
                ? `${styles.filterLink} ${styles.filterLinkActive}`
                : styles.filterLink
            }
            to={appRoutes.todos({
              search: { filter: "active", q: props.search.q },
            })}
          >
            Active
          </Link>
          <Link
            class={
              props.search.filter === "completed"
                ? `${styles.filterLink} ${styles.filterLinkActive}`
                : styles.filterLink
            }
            to={appRoutes.todos({
              search: { filter: "completed", q: props.search.q },
            })}
          >
            Completed
          </Link>
        </nav>

        <form
          class={styles.inlineForm}
          onSubmit={(e) => {
            e.preventDefault();
            send("applySearch");
          }}
        >
          <input
            class={sharedStyles.input}
            type="search"
            aria-label="Search todos"
            placeholder="Search todos"
            value={ctx.searchDraft}
            onInput={(e) => send("setSearchDraft", e.currentTarget.value)}
          />
          <button
            class={`${sharedStyles.button} ${styles.inlineFormButton}`}
            type="submit"
          >
            Search
          </button>
        </form>

        <form
          class={styles.inlineForm}
          onSubmit={(e) => {
            e.preventDefault();
            send("create");
          }}
        >
          <input
            class={sharedStyles.input}
            type="text"
            aria-label="New todo"
            placeholder="What needs to be done?"
            value={ctx.newTitle}
            onInput={(e) => send("setNewTitle", e.currentTarget.value)}
          />
          <button
            class={`${sharedStyles.button} ${sharedStyles.buttonPrimary} ${styles.inlineFormButton}`}
            type="submit"
            disabled={isBusy || ctx.newTitle.trim().length === 0}
          >
            Add Todo
          </button>
        </form>

        {ctx.error ? (
          <p class={sharedStyles.alert} role="alert" aria-label={ctx.error}>
            {ctx.error}
          </p>
        ) : null}

        {queries.todos.match({
          loading: () => (
            <p class={sharedStyles.statusText} role="status" aria-label="Loading todos...">
              Loading todos...
            </p>
          ),
          error: (err) => (
            <div>
              <p class={sharedStyles.alert} role="alert" aria-label={err.message}>
                {err.message}
              </p>
              <button
                class={`${sharedStyles.button} ${sharedStyles.buttonPrimary}`}
                type="button"
                onClick={on("retry")}
              >
                Retry
              </button>
            </div>
          ),
          ready: (items) =>
            items.length === 0 ? (
              <p class={sharedStyles.statusText}>No todos match the current filter.</p>
            ) : (
              <ul class={styles.todoList}>
                <Each items={items} key={(item) => item.id}>
                  {(item) => (
                    <li class={styles.todoItem}>
                      <button
                        class={
                          item.done
                            ? `${styles.toggleBtn} ${styles.toggleBtnDone}`
                            : styles.toggleBtn
                        }
                        type="button"
                        disabled={isBusy}
                        aria-label={
                          item.done
                            ? `Mark ${item.title} active`
                            : `Mark ${item.title} done`
                        }
                        onClick={() => send("toggle", item)}
                      >
                        {item.done ? "✓" : ""}
                      </button>
                      <span
                        class={
                          item.done
                            ? `${styles.todoTitle} ${styles.todoTitleDone}`
                            : styles.todoTitle
                        }
                      >
                        {item.title}
                      </span>
                      <div class={styles.todoActions}>
                        <Link
                          class={`${sharedStyles.button} ${styles.actionBtn}`}
                          aria-label={`Edit ${item.title}`}
                          to={appRoutes.editTodo({ id: item.id })}
                        >
                          Edit
                        </Link>
                        <button
                          class={`${sharedStyles.button} ${sharedStyles.buttonDanger} ${styles.actionBtn}`}
                          type="button"
                          disabled={isBusy}
                          aria-label={`Delete ${item.title}`}
                          onClick={() => send("delete", item.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  )}
                </Each>
              </ul>
            ),
        })}
      </main>
    );
  },
  examples: [
    {
      name: "shows loading message while fetching todos",
      stores: [createSessionStore()],
      mocks: new Map([[listTodos, () => new Promise(() => {})]]),
      expect: {
        state: "loading",
        a11y: [{ role: "status", name: "Loading todos...", exists: true }],
      },
    },
    {
      name: "shows error alert and retry button when listTodos fails",
      stores: [createSessionStore()],
      mocks: new Map([
        [
          listTodos,
          () => {
            throw new Error("Network down");
          },
        ],
      ]),
      expect: {
        state: "error",
        a11y: [
          { role: "alert", name: "Network down" },
          { role: "button", name: "Retry" },
        ],
      },
    },
    {
      name: "renders todos with Each and creates a new todo",
      stores: [createSessionStore()],
      mocks: new Map([
        [listTodos, [{ id: "1", title: "Write docs", done: false }]],
        [createTodo, { id: "2", title: "Ship example", done: false }],
      ]),
      steps: [
        { input: { role: "textbox", name: "New todo" }, value: "Ship example" },
        { click: { role: "button", name: "Add Todo" } },
      ],
      expect: {
        state: "idle",
        ctx: { newTitle: "", error: null },
        a11y: [
          { role: "heading", name: "Todos", level: 1 },
          { role: "link", name: "Edit Write docs" },
        ],
      },
    },
    {
      name: "rolls back optimistic delete when deleteTodo fails",
      stores: [createSessionStore()],
      mocks: new Map([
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
        ctx: { error: "Delete failed" },
        a11y: [
          { role: "alert", name: "Delete failed" },
          { role: "link", name: "Edit Keep me" },
        ],
      },
    },
  ],
});
