export interface DiagnosticExplanation {
  readonly code: string;
  readonly title: string;
  readonly explanation: string;
  /** Code that reports the diagnostic. */
  readonly bad?: string;
  /** The same intent written the way Polyph supports. */
  readonly good?: string;
}

const DIAGNOSTICS_PAGE = "https://seppwc.github.io/polyph/docs/diagnostics";

export function getDiagnosticDocRef(code: string): string {
  return `${DIAGNOSTICS_PAGE}#${code.toLowerCase()}`;
}

export function explainDiagnostic(
  code: string,
): DiagnosticExplanation | undefined {
  const wanted = code.toUpperCase();
  return DIAGNOSTIC_CATALOG.find((entry) => entry.code === wanted);
}

export const DIAGNOSTIC_CATALOG: ReadonlyArray<DiagnosticExplanation> = [
  {
    code: "POLYPH100",
    title: "Syntax error",
    explanation: "The file is not valid TypeScript or TSX, so nothing else was checked.",
  },
  {
    code: "POLYPH101",
    title: "JSX compilation failed",
    explanation: "The file parsed, but its JSX could not be turned into DOM code.",
  },
  {
    code: "POLYPH310",
    title: "Untyped or invalid route",
    explanation:
      "Links and redirects take a route helper, not a URL string, so that renamed routes and missing params fail the check.",
    bad: `const Nav = () => <Link to="/todos">Todos</Link>;`,
    good: `const Nav = () => <Link to={appRoutes.todos()}>Todos</Link>;`,
  },
  {
    code: "POLYPH402",
    title: "Side effect outside invoke",
    explanation:
      "view only describes output. Async work belongs in a state's invoke, which tracks loading, errors and cancellation. Timers, sockets and DOM libraries belong in connect, which returns its cleanup.",
    bad: `component("Clock", {
  view: () => {
    setInterval(tick, 1000);
    return <p>Clock</p>;
  },
});`,
    good: `component("Clock", {
  initial: "running",
  events: { tick: null },
  states: { running: { on: { tick: {} } } },
  connect: ({ send }) => {
    const timer = setInterval(() => send("tick"), 1000);
    return () => clearInterval(timer);
  },
  view: () => <p>Clock</p>,
});`,
  },
  {
    code: "POLYPH404",
    title: "ctx or a store was mutated",
    explanation:
      "ctx is read-only. Return the changed fields from assign, so every change is a traced transition.",
    bad: `machine({
  initial: "idle",
  ctx: { count: 0 },
  events: { add: null },
  states: { idle: { on: { add: { assign: (ctx) => { ctx.count++; } } } } },
});`,
    good: `machine({
  initial: "idle",
  ctx: { count: 0 },
  events: { add: null },
  states: { idle: { on: { add: { assign: (ctx) => ({ count: ctx.count + 1 }) } } } },
});`,
  },
  {
    code: "POLYPH405",
    title: "fetch outside an endpoint",
    explanation:
      "Requests go through query.read or query.write, which validate the response and make it mockable in examples.",
    bad: `const loadTodos = () => fetch("/api/todos");`,
    good: `const listTodos = query.read({
  returns: t.array(t.string()),
  run: () => fetch("/api/todos").then((response) => response.json()),
});`,
  },
  {
    code: "POLYPH406",
    title: "send called while rendering",
    explanation: "send(...) in JSX runs at once. Pass a function that calls it.",
    bad: `component("Save", {
  initial: "idle",
  events: { save: null },
  states: { idle: { on: { save: {} } } },
  view: ({ send }) => <button onClick={send("save")}>Save</button>,
});`,
    good: `component("Save", {
  initial: "idle",
  events: { save: null },
  states: { idle: { on: { save: {} } } },
  view: ({ send }) => <button onClick={() => send("save")}>Save</button>,
});`,
  },
  {
    code: "POLYPH408",
    title: "Query data copied into ctx",
    explanation:
      "Server data lives in the query cache. A copy in ctx goes out of date; read it from queries instead.",
    bad: `const todos = query(listTodos);
component("Todos", {
  initial: "idle",
  ctx: { todos: todos.data },
  states: { idle: {} },
  view: ({ ctx }) => <p>{ctx.todos.length}</p>,
});`,
    good: `component("Todos", {
  queries: { todos: listTodos },
  view: ({ queries }) => <p>{queries.todos.data?.length}</p>,
});`,
  },
  {
    code: "POLYPH410",
    title: "invoke without onError",
    explanation: "Every request can fail, so every invoke says where a failure leads.",
    bad: `machine({
  initial: "saving",
  ctx: {},
  states: { saving: { invoke: { run: save, onDone: { to: "saved" } } }, saved: {} },
});`,
    good: `machine({
  initial: "saving",
  ctx: { error: null },
  states: {
    saving: {
      invoke: {
        run: save,
        onDone: { to: "saved" },
        onError: { to: "failed", assign: (_, env) => ({ error: env.error.message }) },
      },
    },
    saved: {},
    failed: {},
  },
});`,
  },
  {
    code: "POLYPH411",
    title: "Undeclared event",
    explanation:
      "Events are declared once in events, with a payload schema or null, so sends and handlers are typed.",
    bad: `component("Counter", {
  initial: "idle",
  events: { add: null },
  states: { idle: { on: { add: {} } } },
  view: ({ send }) => <button onClick={() => send("increment")}>Add</button>,
});`,
    good: `component("Counter", {
  initial: "idle",
  events: { add: null },
  states: { idle: { on: { add: {} } } },
  view: ({ send }) => <button onClick={() => send("add")}>Add</button>,
});`,
  },
  {
    code: "POLYPH412",
    title: "Transition to a missing state",
    explanation: "to and initial must name a key of states. Otherwise mounting throws.",
    bad: `machine({
  initial: "idle",
  ctx: {},
  events: { save: null },
  states: { idle: { on: { save: { to: "savng" } } }, saving: {} },
});`,
    good: `machine({
  initial: "idle",
  ctx: {},
  events: { save: null },
  states: { idle: { on: { save: { to: "saving" } } }, saving: {} },
});`,
  },
  {
    code: "POLYPH413",
    title: "Unreachable state",
    explanation: "No transition leads to the state, so it is dead code or a transition is missing.",
    bad: `machine({ initial: "idle", ctx: {}, states: { idle: {}, saved: {} } });`,
    good: `machine({
  initial: "idle",
  ctx: {},
  events: { save: null },
  states: { idle: { on: { save: { to: "saved" } } }, saved: {} },
});`,
  },
  {
    code: "POLYPH414",
    title: "Unhandled event",
    explanation: "The event is declared, but sending it does nothing in any state.",
    bad: `machine({ initial: "idle", ctx: {}, events: { save: null }, states: { idle: {} } });`,
    good: `machine({
  initial: "idle",
  ctx: {},
  events: { save: null },
  states: { idle: { on: { save: { to: "saved" } } }, saved: {} },
});`,
  },
  {
    code: "POLYPH415",
    title: "Event handled by both a task and a state",
    explanation:
      "Events named in tasks start the task and never reach the state, so the transition is dead code.",
    bad: `const removeTodo = query.write({ args: t.string(), returns: t.string(), run: async (id) => id });
component("Todos", {
  initial: "idle",
  events: { remove: t.string() },
  states: { idle: { on: { remove: {} } } },
  tasks: { remove: { run: removeTodo.from(({ event }) => event), key: (id) => id } },
  view: ({ tasks }) => <p>{tasks.remove.pending() ? "Removing..." : ""}</p>,
});`,
    good: `const removeTodo = query.write({ args: t.string(), returns: t.string(), run: async (id) => id });
component("Todos", {
  initial: "idle",
  events: { remove: t.string() },
  states: { idle: {} },
  tasks: { remove: { run: removeTodo.from(({ event }) => event), key: (id) => id } },
  view: ({ tasks }) => <p>{tasks.remove.pending() ? "Removing..." : ""}</p>,
});`,
  },
  {
    code: "POLYPH420",
    title: "Value in view that never updates",
    explanation:
      "view runs once. The compiler keeps const values, returned conditions and early returns live, but not let, loops, switch, ...rest, or an if that does not return.",
    bad: `component("Save", {
  initial: "idle",
  states: { idle: {} },
  view: ({ state }) => {
    let label = "Save";
    if (state === "saving") label = "Saving...";
    return <p>{label}</p>;
  },
});`,
    good: `component("Save", {
  initial: "idle",
  states: { idle: {} },
  view: ({ state }) => {
    const label = state === "saving" ? "Saving..." : "Save";
    return <p>{label}</p>;
  },
});`,
  },
  {
    code: "POLYPH510",
    title: "Incomplete query match",
    explanation: "match needs loading, error and ready, so no request state is forgotten.",
    bad: `import { component, query, t } from "polyph";
const listTodos = query.read({ returns: t.array(t.string()), run: async () => [] });
component("Todos", {
  queries: { todos: listTodos },
  view: ({ queries }) => queries.todos.match({ ready: (todos) => <p>{todos.length}</p> }),
});`,
    good: `import { component, query, t } from "polyph";
const listTodos = query.read({ returns: t.array(t.string()), run: async () => [] });
component("Todos", {
  queries: { todos: listTodos },
  view: ({ queries }) =>
    queries.todos.match({
      loading: () => <p>Loading...</p>,
      error: (error) => <p role="alert">{error.message}</p>,
      ready: (todos) => <p>{todos.length}</p>,
    }),
});`,
  },
  {
    code: "POLYPH511",
    title: "Write endpoint used as a query",
    explanation: "Reading must not change data. Run query.write endpoints from invoke or tasks.",
    bad: `const addTodo = query.write({ returns: t.string(), run: async () => "1" });
const result = query(addTodo);`,
    good: `const addTodo = query.write({ returns: t.string(), run: async () => "1" });
component("Add", {
  initial: "saving",
  states: {
    saving: { invoke: { run: addTodo, onDone: { to: "done" }, onError: { to: "done" } } },
    done: {},
  },
  view: ({ state }) => <p>{state}</p>,
});`,
  },
  {
    code: "POLYPH512",
    title: "Endpoint arguments missing or null",
    explanation:
      "Bind arguments with endpoint.from(...). Only queries may return null, which means not to fetch yet.",
  },
  {
    code: "POLYPH520",
    title: "Query call in view",
    explanation: "Declare queries next to props and states, and read their result in view.",
    bad: `const listTodos = query.read({ returns: t.array(t.string()), run: async () => [] });
component("Todos", { view: () => <p>{query(listTodos).status}</p> });`,
    good: `const listTodos = query.read({ returns: t.array(t.string()), run: async () => [] });
component("Todos", {
  queries: { todos: listTodos },
  view: ({ queries }) => <p>{queries.todos.status}</p>,
});`,
  },
  {
    code: "POLYPH540",
    title: "Query status without an example",
    explanation: "With --strict, each query needs an example where it succeeds and one where it fails.",
    bad: `import { component, mock, query, t } from "polyph";
const listTodos = query.read({ returns: t.array(t.string()), run: async () => [] });
component("Todos", {
  queries: { todos: listTodos },
  view: ({ queries }) => <p>{queries.todos.status}</p>,
  examples: [{ mocks: [mock(listTodos, ["Buy milk"])], expect: { state: null } }],
});`,
    good: `import { component, mock, query, t } from "polyph";
const listTodos = query.read({ returns: t.array(t.string()), run: async () => [] });
component("Todos", {
  queries: { todos: listTodos },
  view: ({ queries }) => <p>{queries.todos.status}</p>,
  examples: [
    { mocks: [mock(listTodos, ["Buy milk"])], expect: { state: null } },
    { mocks: [mock.error(listTodos, "Offline")], expect: { state: null } },
  ],
});`,
  },
  {
    code: "POLYPH550",
    title: "Mock not tied to an endpoint",
    explanation:
      "Mocks refer to the endpoint itself, so their values are checked against its returns schema.",
    bad: `component("Todos", {
  view: () => <p>Todos</p>,
  examples: [{ mocks: { "/api/todos": [] }, expect: { state: null } }],
});`,
    good: `component("Todos", {
  view: () => <p>Todos</p>,
  examples: [{ mocks: [mock(listTodos, [])], expect: { state: null } }],
});`,
  },
  {
    code: "POLYPH560",
    title: "React or XState habit",
    explanation:
      "Hooks, className, .map() in JSX, and XState names such as cond and target look right but do not exist here. The fix names the Polyph equivalent.",
    bad: `component("Name", { view: () => <p className="name">Ada</p> });`,
    good: `component("Name", { view: () => <p class="name">Ada</p> });`,
  },
  {
    code: "POLYPH610",
    title: "Each without a key",
    explanation: "The key tells which row is which, so rows keep their DOM and focus when the list changes.",
    bad: `const List = () => <Each items={names}>{(name) => <li>{name}</li>}</Each>;`,
    good: `const List = () => (
  <Each items={names} key={(name) => name}>{(name) => <li>{name}</li>}</Each>
);`,
  },
  {
    code: "POLYPH620",
    title: "Control or image without a name",
    explanation:
      "Buttons, links, fields and images need a name that assistive technology can announce. Example steps find elements by the same name.",
    bad: `const Search = () => <input type="search" placeholder="Search" />;`,
    good: `const Search = () => <input type="search" aria-label="Search" placeholder="Search" />;`,
  },
  {
    code: "POLYPH710",
    title: "Query data copied into a store",
    explanation: "Stores hold client state. Components that need server data list the same endpoint in queries.",
    bad: `const todos = query(listTodos);
const Todos = store("Todos", { initial: "idle", ctx: { items: todos.data }, states: { idle: {} } });`,
    good: `const Filter = store("Filter", { initial: "idle", ctx: { text: "" }, states: { idle: {} } });`,
  },
  {
    code: "POLYPH720",
    title: "Guard redirect loop",
    explanation: "Two or more guards redirect to each other, so navigation never settles.",
  },
  {
    code: "POLYPH730",
    title: "Missing notFound route",
    explanation: "routes(...) needs a notFound route for URLs that match nothing.",
    bad: `const appRoutes = routes({ home: route("/", { component: Home }) });`,
    good: `const appRoutes = routes({
  home: route("/", { component: Home }),
  notFound: route("*", { component: NotFound }),
});`,
  },
];

/** The reference as Markdown, for the docs site and `polyph explain`. */
export function formatDiagnosticExplanation(
  entry: DiagnosticExplanation,
): string {
  const sections = [`## ${entry.code}`, `**${entry.title}.** ${entry.explanation}`];
  if (entry.bad) sections.push("Reported:", codeBlock(entry.bad));
  if (entry.good) sections.push("Instead:", codeBlock(entry.good));
  return sections.join("\n\n");
}

function codeBlock(code: string): string {
  return `\`\`\`tsx\n${code}\n\`\`\``;
}
