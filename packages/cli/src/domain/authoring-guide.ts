export interface ConceptExample {
  readonly concept: string;
  /** Matches source that uses the concept. */
  readonly usage: RegExp;
  readonly code: string;
}

/**
 * One working example per concept, for `polyph digest`. A test checks each with
 * the compiler, so they cannot drift from the API.
 */
export const CONCEPT_EXAMPLES: ReadonlyArray<ConceptExample> = [
  {
    concept: "Component: typed props, events and states",
    usage: /\bcomponent\(/,
    code: `import { component, t } from "polyph";

export const Counter = component("Counter", {
  props: { step: t.default(t.int(), 1), onReset: t.event(t.object({ from: t.int() })) },
  events: { add: null, reset: null },
  initial: "counting",
  ctx: { count: 0 },
  states: {
    counting: {
      on: {
        add: { assign: (ctx, { props }) => ({ count: ctx.count + props.step }) },
        reset: { to: "done", guard: (ctx) => ctx.count > 0 },
      },
    },
    done: {},
  },
  view: ({ ctx, state, send, emit }) => (
    <section>
      <p>{ctx.count}</p>
      <button disabled={state === "done"} onClick={() => send("add")}>Add</button>
      <button onClick={() => { emit("onReset", { from: ctx.count }); send("reset"); }}>Reset</button>
    </section>
  ),
});`,
  },
  {
    concept: "Schemas and endpoints",
    usage: /\bquery\.(read|write)\(|\bt\.object\(/,
    code: `import { query, t } from "polyph";

export const Todo = t.object({ id: t.string(), title: t.string({ min: 1 }), status: t.enum(["open", "done"]) });

export const listTodos = query.read({
  args: t.object({ status: t.default(t.string(), "all") }),
  returns: t.array(Todo),
  run: async ({ status }) => (await fetch(\`/api/todos?status=\${status}\`)).json(),
});

export const deleteTodo = query.write({
  args: t.object({ id: t.string() }),
  returns: t.boolean(),
  invalidates: [listTodos],
  run: async ({ id }) => (await fetch(\`/api/todos/\${id}\`, { method: "DELETE" })).ok,
});`,
  },
  {
    concept:
      "Reading data, and rows that each run a request (queries, tasks, mock)",
    usage: /\bqueries:|\btasks:|\bmock\b/,
    code: `import { component, Each, mock, query, t } from "polyph";

const listTodos = query.read({ returns: t.array(t.string()), run: async () => ["Buy milk"] });
const deleteTodo = query.write({ args: t.string(), returns: t.string(), invalidates: [listTodos], run: async (id) => id });

export const Todos = component("Todos", {
  queries: { todos: listTodos },
  events: { remove: t.string() },
  initial: "idle",
  states: { idle: {} },
  tasks: { remove: { run: deleteTodo.from(({ event }) => event), key: (id) => id } },
  view: ({ queries, tasks, send }) =>
    queries.todos.match({
      loading: () => <p role="status" aria-label="Loading">Loading</p>,
      error: (error, retry) => <button onClick={retry}>{error.message}</button>,
      ready: (todos) => (
        <ul>
          <Each items={todos} key={(todo) => todo}>
            {(todo) => (
              <li>
                {todo}
                <button disabled={tasks.remove.pending(todo)} onClick={() => send("remove", todo)}>Delete</button>
              </li>
            )}
          </Each>
        </ul>
      ),
    }),
  examples: [
    { name: "ready", mocks: [mock(listTodos, ["Buy milk"])], expect: { state: "idle" } },
    { name: "error", mocks: [mock.error(listTodos, "Offline")], expect: { state: "idle" } },
    { name: "loading", mocks: [mock.pending(listTodos)], expect: { state: "idle" } },
  ],
});`,
  },
  {
    concept: "Form: fields, errors, then a request (form, invoke, effect)",
    usage: /\bform:|\binvoke:/,
    code: `import { component, query, t } from "polyph";

const Profile = t.object({ name: t.string({ min: 1 }), email: t.email() });
const saveProfile = query.write({ args: Profile, returns: Profile, run: async (profile) => profile });

export const ProfileForm = component("ProfileForm", {
  props: { onSaved: t.event(Profile) },
  events: { save: Profile },
  form: { submit: "save" },
  initial: "editing",
  ctx: { error: null as string | null },
  states: {
    editing: { on: { save: { to: "saving", assign: () => ({ error: null }) } } },
    saving: {
      invoke: {
        run: saveProfile.from(({ event }) => event),
        onDone: { to: "saved", effect: (_, { event, props }) => props.onSaved?.(event) },
        onError: { to: "editing", assign: (_, { error }) => ({ error: error.message }) },
      },
    },
    saved: {},
  },
  view: ({ ctx, form, state }) => (
    <form {...form.props}>
      <input aria-label="Name" {...form.field("name")} />
      <p {...form.errorProps("name")} />
      <input type="email" aria-label="Email" {...form.field("email")} />
      <p {...form.errorProps("email")} />
      {ctx.error ? <p role="alert">{ctx.error}</p> : null}
      <button disabled={state === "saving"}>Save</button>
    </form>
  ),
});`,
  },
  {
    concept: "DOM libraries, timers and sockets (connect)",
    usage: /\bconnect:/,
    code: `import { component } from "polyph";

export const Clock = component("Clock", {
  events: { tick: null },
  initial: "running",
  ctx: { seconds: 0 },
  states: { running: { on: { tick: { assign: (ctx) => ({ seconds: ctx.seconds + 1 }) } } } },
  connect: ({ element, send, watch, ctx }) => {
    const timer = setInterval(() => send("tick"), 1000);
    watch(() => ctx.seconds, (seconds) => element("clock").setAttribute("data-seconds", String(seconds)));
    return () => clearInterval(timer);
  },
  view: ({ ctx, ref }) => <time ref={ref("clock")}>{ctx.seconds}</time>,
});`,
  },
  {
    concept: "Store shared by components",
    usage: /\bstore\(|\bstores:/,
    code: `import { component, store } from "polyph";

export const Theme = store("Theme", {
  initial: "light",
  ctx: {},
  events: { toggle: null },
  states: { light: { on: { toggle: { to: "dark" } } }, dark: { on: { toggle: { to: "light" } } } },
});

export const ThemeButton = component("ThemeButton", {
  stores: { theme: Theme },
  view: ({ stores }) => <button onClick={() => stores.theme.send("toggle")}>{stores.theme.state}</button>,
});`,
  },
  {
    concept: "Routes and links",
    usage: /\broutes?\(|\bLink\b|\bredirect:/,
    code: `import { component, createRouter, Link, route, Router, routes, t } from "polyph";

const Home = component("Home", { view: () => <h1>Home</h1> });
const NotFound = component("NotFound", { view: () => <h1>Not found</h1> });
const TodoPage = component("TodoPage", { props: { id: t.string() }, view: ({ props }) => <h1>{props.id}</h1> });

export const appRoutes = routes({
  home: route("/", { component: Home }),
  todo: route("/todos/:id", { params: t.object({ id: t.string() }), component: TodoPage }),
  notFound: route("*", { component: NotFound }),
});

export const App = component("App", {
  view: () => (
    <main>
      <Link to={appRoutes.todo({ id: "1" })}>First todo</Link>
      <Router router={createRouter(appRoutes)} />
    </main>
  ),
});`,
  },
];
