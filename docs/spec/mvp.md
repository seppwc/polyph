# Polyph MVP Specification (Frozen v0.1)

This document defines the frozen MVP API surface for Polyph.
All packages in v0.1 MUST follow this specification.

## 1. Core Principles

1. **One way to do each thing.**
   Polyph provides one canonical pattern for each task.
   Redundant aliases and sugar are removed.
2. **Explicit over implicit.**
   State, side effects, data fetching, and events are declared in static structures.
3. **Machine-first and deterministically introspectable.**
   Every stateful unit is a finite state machine with a serializable context (`ctx`).
4. **Zero-hallucination AI ergonomics.**
   The compiler enforces strict single-file rules (`POLYPHxxx`) and emits machine-readable fixes.

### Cut from MVP

The following APIs are cut from MVP to enforce Principle 1:

- `local()` — use `machine` `ctx` and `states` instead.
- `action()` — use inline `assign` or `invoke` callbacks instead.
- `.orElse()` on query results — use exhaustive `.match({ loading, error, ready })` instead.

### Deferred to Post-MVP

- SSR, streaming, and resumability.
- Server functions and RPC (D17).
- Whole-program query hoisting.
- `@polyph/ui` primitives (`Button`, `Field`, `Alert`, `Skeleton`) and styling tokens.

### Unified Spelling

Polyph uses `ctx` (never `context`) in all machine definitions, store definitions, views, snapshots, and test expectations.

---

## 2. Schema Builder (`t`) and Standard Schema

`polyph` exports `t` for runtime validation, static TypeScript inference, and compiler AST inspection.

```ts
import { t } from "polyph";

const Todo = t.object({
  id: t.string(),
  title: t.string(),
  done: t.default(t.boolean(), false),
  priority: t.optional(t.int()),
});

type Todo = t.infer<typeof Todo>;
```

### Supported Builders

- Primitives: `t.string()`, `t.number()`, `t.int()`, `t.boolean()`, `t.date()`
- Composites: `t.array(schema)`, `t.object(shape)`, `t.union(...schemas)`
- Exact values and shapes: `t.enum(values)`, `t.literal(value)`, `t.record(schema)`, `t.nullable(schema)`, `t.email()`
- Constraints: `min`, `max` and `message` on `t.string`, `t.number`, `t.int` and `t.array`, and `pattern` on `t.string`
- Modifiers: `t.optional(schema)`, `t.default(schema, value)`
- Events: `t.event(payloadSchema?)` (used in component `props` for child-to-parent communication; see D29)

### Standard Schema v1 Interop

`t` schemas implement Standard Schema v1 (`~standard`).
API and route boundaries also accept any external validator that implements Standard Schema v1.

---

## 3. Statechart Runtime (`machine`)

Every stateful component and store uses a declarative statechart with plain, serializable `ctx`.

### Structure

```ts
{
  initial: "idle",
  ctx: { count: 0 },
  states: {
    idle: {
      on: {
        increment: {
          guard: (ctx) => ctx.count < 10,
          assign: (ctx) => ({ count: ctx.count + 1 }),
        },
        submit: {
          to: "submitting",
        },
      },
    },
    submitting: {
      enter: (ctx, env) => { /* optional entry action */ },
      exit: (ctx, env) => { /* optional exit action */ },
      invoke: {
        run: api.save.from(({ ctx }) => ctx),
        onDone: {
          to: "idle",
          assign: (ctx, env) => ({ count: env.event.count }),
        },
        onError: {
          to: "failed",
          assign: (ctx, env) => ({ error: env.error.message }),
        },
      },
      after: {
        5000: { to: "timedOut" },
      },
    },
    failed: {},
    timedOut: {},
  },
}
```

### Rules

- **Object-only transitions.** Every transition is an object `{ to?, guard?, assign?, effect? }`. `effect` runs after the new state is set.
- **Typed state names.** `initial` and `to` MUST name a state in `states` (`POLYPH412`).
- **Unified callback signature.** `guard`, `assign`, `enter`, `exit`, and `invoke.run` all receive `(ctx, env)`.
- **`env` shape:** `{ props, event, error, stores, queries }`.
  - In `onDone`, `env.event` holds the resolved value from `invoke.run`.
  - In `onError`, `env.error` holds the thrown error.
- **Declared `events`.** Every event used in `on` or sent from `view` MUST be declared in `events` with a payload schema or `null` (`POLYPH411`). Payloads are validated at runtime in development and tests, and schema defaults and transforms apply in every build. In production an invalid payload is passed through unchanged.
- **Run to completion.** An event sent while a transition is running is queued and handled once that transition finishes; `send` returns `true` for a queued event.
- **Required `onError`.** Every `invoke` block MUST define `onError` (`POLYPH410`).
- **Immutability.** `assign` returns a partial `ctx` object merged with structural sharing. Direct mutation of `ctx` outside `assign` is forbidden (`POLYPH404`).
- **Dispatch helpers in views:**
  - `send(event, payload?)` dispatches an event inside a handler body (for example, `onClick={() => send("increment")}`). Calling `send(...)` directly in a JSX prop expression is forbidden (`POLYPH406`).
  - `can(event)` returns `true` if the event has an enabled transition in the current state.

---

## 4. Components, Views, and Child-to-Parent Events

`component(name, def)` defines a UI component with a run-once `view` and fine-grained signal bindings.

```tsx
import { component, t } from "polyph";

export const Counter = component("Counter", {
  props: {
    initialCount: t.default(t.int(), 0),
    onChanged: t.event(t.int()),
  },
  events: { inc: null },
  initial: "ready",
  ctx: (props) => ({ count: props.initialCount }),
  states: {
    ready: {
      on: {
        inc: {
          assign: (ctx) => ({ count: ctx.count + 1 }),
        },
      },
    },
  },
  view: ({ ctx, send, emit }) => (
    <div>
      <span>{ctx.count}</span>
      <button onClick={() => send("inc")}>Add</button>
      <button onClick={() => emit("onChanged", ctx.count)}>Notify</button>
    </div>
  ),
});
```

### View Rules

- `view` executes once per component instance. Reactive expressions update only bound DOM nodes.
- `view` MUST be pure. Side effects and API calls in `view` are forbidden (`POLYPH402`).
- **Child-to-parent communication (D29).** Components declare emitted events in `props` with `t.event(payloadSchema?)`.
  The child calls `emit("eventName", payload)`.
  The parent binds an event handler such as `() => send("parentEvent")` to that prop.
  Arbitrary callback props are not part of the MVP pattern.

### Forms, Tasks and Connections

- **`form: { submit, initial?, resetOn? }`:** Fields come from the object schema of the `submit` event. A valid submit sends that event with the parsed values; an invalid one shows errors and sends nothing.
- **`tasks: { event: { run, key? } }`:** Runs a request beside the current state when the event is sent, one at a time per key. Such an event MUST NOT also appear in `on` (`POLYPH415`).
- **`connect`:** Runs after mounting, for DOM libraries, timers and sockets, and MUST return a function that undoes it.

### Built-in Control Components

- **`<Each items={array} key={(item) => item.id}>`:** Renders a keyed list. Missing `key` is a compile error (`POLYPH610`).
- **`<Boundary fallback={(err, reset) => ...} loading={...}>`:** Catches thrown render errors and shows fallback UI.

---

## 5. Data Fetching (`query`)

Server state lives in the query cache, never in machine `ctx` (`POLYPH408`).

### Defining Endpoints

```ts
import { query, t } from "polyph";

export const listTodos = query.read({
  args: t.object({ filter: t.optional(t.string()) }),
  returns: t.array(Todo),
  run: async ({ filter }) => {
    const res = await fetch(`/api/todos?filter=${filter ?? ""}`);
    if (!res.ok) throw new Error("Failed to load todos");
    return res.json();
  },
});

export const createTodo = query.write({
  args: t.object({ title: t.string() }),
  returns: Todo,
  invalidates: [listTodos],
  run: async ({ title }) => {
    const res = await fetch("/api/todos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (!res.ok) throw new Error("Failed to create todo");
    return res.json();
  },
});
```

### Rules

- Raw `fetch` is allowed only inside `query` `run` (`POLYPH405`).
- `queries.<alias>` in `view` is `{ status: "idle" | "loading" | "error" | "ready", data, error, isPrevious, retry, refetch }`. Calling `query(readEndpoint, args)` in `view` is deprecated (`POLYPH520`).
- `.from(select, { keepPrevious: true })` keeps the previous data, with `isPrevious: true`, while data for new args loads.
- `queries` accepts `query.read` endpoints only (`POLYPH511`), listed bare when `args` is omitted or bound with `.from(({ props, ctx }) => ...)` (`POLYPH512`). Returning `null` skips the query with status `"idle"`.
- Passing a `write` endpoint to `queries` fails at compile time (`POLYPH511`) and runtime.
- Consumers MUST use exhaustive `.match({ idle?, loading, error, ready })` (`POLYPH510`, `POLYPH540`).
- `write` and `read` endpoints run inside `component` `invoke.run` via bare endpoints (when `args` is omitted) or `endpoint.from(({ props, ctx, event }) => ...)` (`null` is not allowed in `invoke.run`, `POLYPH512`). Calling `endpoint.run()` inside a component is a compile error (`POLYPH402`).
- `invalidates` refreshes matching cached `read` queries when a `write` succeeds.
- `optimistic: { query, args, apply }` updates the cache immediately and rolls back automatically if `invoke` enters `onError`.

---

## 6. App Stores (`store`, `stores`, `<Scope>`)

`store(name, def)` creates an app-scoped state machine using the same syntax as `machine`.

```ts
import { store, t } from "polyph";

export const SessionStore = store("Session", {
  initial: "guest",
  ctx: { userId: null as string | null, token: null as string | null },
  persist: ["token"],
  events: {
    login: t.object({ userId: t.string(), token: t.string() }),
    logout: null,
  },
  states: {
    guest: {
      on: {
        login: {
          to: "authenticated",
          assign: (_, env) => ({
            userId: env.event.userId,
            token: env.event.token,
          }),
        },
      },
    },
    authenticated: {
      on: {
        logout: {
          to: "guest",
          assign: () => ({ userId: null, token: null }),
        },
      },
    },
  },
});
```

### Rules

- Components bind stores with `stores: { session: SessionStore }` and read `stores.session` in `view` and `env`.
- `persist` saves listed `ctx` keys to `localStorage` in MVP.
- Cross-store subscriptions declare `"Session.logout": SessionStore.events.logout` in `events` and handle `"Session.logout"` in `on`.
- `<Scope stores={{ session: testSession }}>...</Scope>` overrides stores for a component subtree.
- Stores MUST NOT mirror query results (`POLYPH710`).

---

## 7. Typed Router (`@polyph/router`)

The router uses one explicit typed route table.

```tsx
import { routes, route, Link, Outlet } from "polyph";
import { t } from "polyph";

export const appRoutes = routes({
  home: route("/", {
    search: t.object({ q: t.default(t.string(), "") }),
    component: TodoListPage,
  }),
  detail: route("/todos/:id", {
    params: t.object({ id: t.string() }),
    component: TodoDetailPage,
    guard: ({ stores }) =>
      stores.session.state === "authenticated" ? true : appRoutes.login(),
  }),
  login: route("/login", {
    component: LoginPage,
  }),
  notFound: route("*", {
    component: NotFoundPage,
  }),
});
```

### Rules

- `notFound` is required (`POLYPH730`).
- `title` (a string or a function of `{ params, search }`) sets the document title; the deepest matched route that has one wins.
- `lazy(load, { loading?, error? })` as `component` loads a page when it is first shown.
- `<Link to={appRoutes.detail({ id: "1" })} />` requires typed route helpers. Raw URL strings or invalid params fail (`POLYPH310`).
- Nested routes use `children` and render via `<Outlet />`. A layout stays mounted while its child routes, their params, or the search params change; it remounts when its own path params change.
- Guards are synchronous. A guard that returns a promise throws.
- Guard redirect loops are rejected (`POLYPH720`).
- `state.redirect` navigates declaratively on state entry (e.g. `redirect: () => appRoutes.home()`).
- Router state is exposed as a built-in store in `snapshot()` and `log()`.

---

## 8. Introspection, Testing, and Contracts

```ts
import { mount } from "polyph";

const app = mount(<TodoListPage />);
const snap = app.snapshot(); // { component, state, ctx, a11y, query, stores, route }
const events = app.log();
app.replay(events);
```

### Component `examples` and `contract`

Components may define `examples` and `contract`:

- `mocks`: a list of `mock(endpoint, value)`, `mock.error(endpoint, message)` and `mock.pending(endpoint)`, or a `Map` keyed by endpoint. Never raw URL strings (`POLYPH550`).
- `expect`: closed vocabulary `{ state?, ctx?, emitted?, a11y? }`.
- `contract`: `{ never: Array<(snap) => boolean> }` checked at runtime and during `polyph test` fuzzing.

During `vite dev`, `/__polyph` serves live app state, component trees, stores, routes, and API schemas as JSON.

---

## 9. Compiler Diagnostics (`POLYPHxxx`)

Every compiler diagnostic emits a structured JSON object:

```ts
{
  code: string;
  severity: "error" | "warning";
  file: string;
  span: { start: number; end: number; line: number; column: number };
  message: string;
  why: string;
  fix?: {
    kind: "safe" | "hint"; // only "safe" can be applied unedited
    description: string;
    replacement: string;
    span?: { start: number; end: number; line: number; column: number };
    target?: string;
  };
  docRef: string;
}
```

### MVP Diagnostic Codes

| Code        | Rule                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------ |
| `POLYPH100` | TypeScript or TSX syntax error                                                             |
| `POLYPH101` | Babel JSX-to-DOM codegen transform failure                                                 |
| `POLYPH310` | Invalid route params or raw URL string in `<Link>` / `state.redirect`                            |
| `POLYPH402` | Side effect or API call inside `view` or outside `invoke`                                  |
| `POLYPH404` | Direct mutation of `ctx` or store state outside `assign`                                   |
| `POLYPH405` | Raw `fetch` outside `query` `run`                                                      |
| `POLYPH406` | `send(...)` evaluated outside an event-handler body (wrap in `() => send(...)`)      |
| `POLYPH408` | Query result assigned into machine `ctx`                                                   |
| `POLYPH410` | `invoke` block missing required `onError` transition                                       |
| `POLYPH411` | Event used in `on` or `send(...)` is not declared in `events`                              |
| `POLYPH412` | Transition or `initial` names a state that does not exist                                  |
| `POLYPH413` | State that no transition leads to                                                          |
| `POLYPH414` | Declared event that no state or task handles                                               |
| `POLYPH415` | Event has both a task and a transition                                                     |
| `POLYPH420` | Value in `view` that never updates                                                         |
| `POLYPH510` | Unhandled query status in `.match(...)`                                                    |
| `POLYPH511` | `write` endpoint passed to `queries`                                                       |
| `POLYPH512` | `null` args or a missing `.from(...)` binding                                              |
| `POLYPH520` | `query(endpoint, args)` in `view` (deprecated)                                             |
| `POLYPH540` | Query status coverage check in `polyph test` / `polyph check --strict`                     |
| `POLYPH550` | String key used in `examples` endpoint `mocks`                                             |
| `POLYPH560` | React/XState habit detected (hooks, callback-prop calls, `.map()` JSX, `cond`, `services`) |
| `POLYPH610` | `<Each>` missing required `key` prop                                                       |
| `POLYPH620` | Control or image without an accessible name                                                |
| `POLYPH710` | Store mirrors query results                                                                |
| `POLYPH720` | Route guard redirect loop detected                                                         |
| `POLYPH730` | `routes(...)` missing required `notFound` route                                            |

### `POLYPH560` Habit-Trap List

Seeded from the pre-compiler LLM authorability experiment (`docs/research/llm-authorability-experiment.md`):

- **React hooks:** `useState`, `useEffect`, `useMemo`, `useCallback`, `useRef`, `useReducer`, `useContext`, `createContext`.
- **React callback-prop calls:** calling `env.props.on*(...)` or `props.on*(...)` instead of `emit("on*", payload)`.
- **React async submit handlers:** `async` JSX handlers calling `*.run(...)` instead of machine `invoke` (`POLYPH402` + `POLYPH560`).
- **React list rendering:** `.map(...)` returning JSX inside `view` instead of `<Each items={...} key={...}>`.
- **XState v4/v5 habits:** `cond`, `services`, `actions`, `target`, `context`, `createMachine`, and `assign(...)` function calls.

---

## 10. Decision Log (D1–D30)

| ID  | Decision                                                       | Rationale                                                                               |
| --- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| D1  | File extension `*.polyph.tsx` for compiled components          | Isolates compiler transforms and enables fast single-file checks.                       |
| D2  | Strictly enforce "One way to do each thing"                    | Prevents LLM choice paralysis and reduces hallucinated variants.                        |
| D3  | Cut `local()`, `action()`, and `.orElse()` from MVP            | Eliminates redundant sugar; re-evaluate post-MVP only with data.                        |
| D4  | Standardize on `ctx` everywhere (cut `context`)                | One spelling across machines, stores, views, snapshots, and tests.                      |
| D5  | Object-only transitions `{ to?, guard?, assign? }`             | Uniform AST shape for compiler checks and agent edits.                                  |
| D6  | Unified `(ctx, env)` callback signature                        | Removes arity mismatches; `env = { props, event, error, nav }`.                         |
| D7  | Plain serializable `ctx` with structural sharing               | Enables deterministic `snapshot()`, `log()`, and `replay()`.                            |
| D8  | `send(event, payload?)` in handler bodies (`() => send("x")`) | Prevents `onClick={send("x")}` immediate-invocation bugs (`POLYPH406`).                 |
| D9  | Required `onError` on every `invoke` (`POLYPH410`)             | Prevents silent unhandled async failures in AI-generated UIs.                           |
| D10 | Thin `t` schema builder + Standard Schema v1                   | Fast TS inference, static AST metadata, and external schema interop.                    |
| D11 | `query.read` / `query.write` split                     | Separates cached queries from state-mutating writes (`POLYPH511`).                      |
| D12 | Exhaustive `.match({ loading, error, ready })`                 | Guarantees every async state is rendered (`POLYPH510`, `POLYPH540`).                    |
| D13 | Ban query results in machine `ctx` (`POLYPH408`, `POLYPH710`)  | Keeps server cache as the single source of truth.                                       |
| D14 | Declarative `optimistic: { query, args, apply }` on `write`    | Standardizes optimistic updates with automatic `onError` rollback.                      |
| D15 | `store(name, def)` uses the same `machine` idiom               | Zero new concepts for app-level state; supports `persist` and `stores`.                 |
| D16 | `<Scope>` subtree store overrides                              | Clean dependency injection for component tests and `examples`.                          |
| D17 | Server functions / RPC                                         | **Deferred to Post-MVP.** MVP uses client `query` over HTTP.                        |
| D18 | Single typed `routes(...)` table with required `notFound`      | Eliminates stringly-typed URL bugs (`POLYPH310`, `POLYPH730`).                          |
| D19 | Restrict `nav.go()` to `enter` and `invoke`                    | Prevents unpredictable navigation during `view` rendering.                              |
| D20 | Run-once `view` with internal fine-grained signal graph        | Avoids React re-render/hook rules while deferring static-path codegen.                  |
| D21 | Require `key` on `<Each>` (`POLYPH610`)                        | Ensures stable DOM reconciliation and predictable list state.                           |
| D22 | `<Boundary>` for render errors and loading states              | Explicit fault containment in the component tree.                                       |
| D23 | Single-file TS Compiler API pass in MVP                        | Fast incremental Vite feedback; defer whole-program hoisting.               |
| D24 | Structured `POLYPHxxx` diagnostics with `why` and `fix`        | Lets coding agents self-correct in one iteration.                                       |
| D25 | `POLYPH560` React/XState habit detector                        | Catches `useEffect`, `setState`, `cond`, `services` immediately.                        |
| D26 | `mount()`, `snapshot()`, `log()`, `replay()` in `polyph` | Deterministic headless testing and bug reproduction.                                    |
| D27 | Built-in component `examples` with closed `expect` keys        | Co-locates verifiable behavior specs with components.                                   |
| D28 | Runtime `contract.never` + event fuzzing in `polyph test`      | Finds invalid state/DOM invariants automatically.                                       |
| D29 | Child-to-parent communication via `t.event(payload)` props     | Replaces arbitrary callback props with typed `emit(name, payload)`.                     |
| D30 | Defer SSR, streaming, resumability, and `@polyph/ui`           | Keeps v0.1 focused on core authorability and compiler verification.                     |

---

## 11. Canonical MVP Examples

### 11.1 List

```tsx
// TodoList.polyph.tsx
import { component, Each, query, t } from "polyph";

const Todo = t.object({
  id: t.string(),
  title: t.string(),
  done: t.boolean(),
});

export const listTodos = query.read({
  args: t.object({}),
  returns: t.array(Todo),
  run: async () => {
    const res = await fetch("/api/todos");
    if (!res.ok) throw new Error("Failed to load todos");
    return res.json();
  },
});

export const TodoList = component("TodoList", {
  queries: { todos: listTodos.from(() => ({})) },
  view: ({ queries }) =>
    queries.todos.match({
      loading: () => <p>Loading todos...</p>,
      error: (err, retry) => (
        <div>
          <p>{err.message}</p>
          <button onClick={retry}>Retry</button>
        </div>
      ),
      ready: (items) => (
        <ul>
          <Each items={items} key={(item) => item.id}>
            {(item) => <li>{item.title}</li>}
          </Each>
        </ul>
      ),
    }),
});
```

### 11.2 Detail

```tsx
// TodoDetail.polyph.tsx
import { component, query, t } from "polyph";

const Todo = t.object({
  id: t.string(),
  title: t.string(),
  notes: t.string(),
});

export const getTodo = query.read({
  args: t.object({ id: t.string() }),
  returns: Todo,
  run: async ({ id }) => {
    const res = await fetch(`/api/todos/${id}`);
    if (!res.ok) throw new Error("Todo not found");
    return res.json();
  },
});

export const TodoDetail = component("TodoDetail", {
  props: {
    id: t.string(),
  },
  queries: { todo: getTodo.from(({ props }) => ({ id: props.id })) },
  view: ({ queries }) =>
    queries.todo.match({
      loading: () => <p>Loading...</p>,
      error: (err, retry) => (
        <div>
          <p>{err.message}</p>
          <button onClick={retry}>Retry</button>
        </div>
      ),
      ready: (item) => (
        <article>
          <h1>{item.title}</h1>
          <p>{item.notes}</p>
        </article>
      ),
    }),
});
```

### 11.3 Prefilled Edit Form

```tsx
// EditTodoForm.polyph.tsx
import { component, query, t } from "polyph";

const Todo = t.object({
  id: t.string(),
  title: t.string(),
});

export const updateTodo = query.write({
  args: Todo,
  returns: Todo,
  run: async (args) => {
    const res = await fetch(`/api/todos/${args.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error("Failed to update todo");
    return res.json();
  },
});

export const EditTodoForm = component("EditTodoForm", {
  props: {
    todo: Todo,
    onSaved: t.event(Todo),
  },
  events: { changeTitle: t.string(), submit: null },
  initial: "editing",
  ctx: (props) => ({
    title: props.todo.title,
    error: null as string | null,
  }),
  states: {
    editing: {
      on: {
        changeTitle: {
          assign: (_, env) => ({ title: env.event, error: null }),
        },
        submit: {
          to: "saving",
          guard: (ctx) => ctx.title.trim().length > 0,
        },
      },
    },
    saving: {
      invoke: {
        run: updateTodo.from(({ props, ctx }) => ({
          id: props.todo.id,
          title: ctx.title,
        })),
        onDone: {
          to: "saved",
        },
        onError: {
          to: "editing",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    saved: {},
  },
  view: ({ props, state, ctx, send, can, emit }) => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send("submit");
      }}
    >
      <input
        aria-label="Title"
        value={ctx.title}
        disabled={state === "saving"}
        onInput={(e) => send("changeTitle", e.currentTarget.value)}
      />
      {ctx.error && <p role="alert">{ctx.error}</p>}
      <button type="submit" disabled={!can("submit")}>
        {state === "saving" ? "Saving..." : "Save"}
      </button>
      {state === "saved" && (
        <button
          type="button"
          onClick={() =>
            emit("onSaved", { id: props.todo.id, title: ctx.title })
          }
        >
          Done
        </button>
      )}
    </form>
  ),
});
```

### 11.4 Delete with Optimistic Rollback

```tsx
// DeleteTodoButton.polyph.tsx
import { component, query, t } from "polyph";
import { listTodos } from "./TodoList.polyph";

export const deleteTodo = query.write({
  args: t.object({ id: t.string() }),
  returns: t.object({ deletedId: t.string() }),
  invalidates: [listTodos],
  optimistic: {
    query: listTodos,
    args: () => ({}),
    apply: (items, { id }) => items.filter((item) => item.id !== id),
  },
  run: async ({ id }) => {
    const res = await fetch(`/api/todos/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Delete failed");
    return { deletedId: id };
  },
});

export const DeleteTodoButton = component("DeleteTodoButton", {
  props: {
    id: t.string(),
  },
  events: { remove: null },
  initial: "idle",
  ctx: { error: null as string | null },
  states: {
    idle: {
      on: {
        remove: { to: "deleting" },
      },
    },
    deleting: {
      invoke: {
        run: deleteTodo.from(({ props }) => ({ id: props.id })),
        onDone: { to: "idle", assign: () => ({ error: null }) },
        onError: {
          to: "idle",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
  },
  view: ({ state, ctx, send }) => (
    <div>
      <button disabled={state === "deleting"} onClick={() => send("remove")}>
        {state === "deleting" ? "Deleting..." : "Delete"}
      </button>
      {ctx.error && <span role="alert">{ctx.error}</span>}
    </div>
  ),
});
```

### 11.5 Multi-Step Wizard

```tsx
// OnboardingWizard.polyph.tsx
import { component, query, t } from "polyph";

export const submitProfile = query.write({
  args: t.object({ name: t.string(), role: t.string() }),
  returns: t.object({ ok: t.boolean() }),
  run: async (args) => {
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error("Save failed");
    return res.json();
  },
});

export const OnboardingWizard = component("OnboardingWizard", {
  events: { setName: t.string(), next: null, setRole: t.string(), back: null, submit: null },
  initial: "step1",
  ctx: { name: "", role: "", error: null as string | null },
  states: {
    step1: {
      on: {
        setName: { assign: (_, env) => ({ name: env.event }) },
        next: { to: "step2", guard: (ctx) => ctx.name.trim().length > 0 },
      },
    },
    step2: {
      on: {
        setRole: { assign: (_, env) => ({ role: env.event }) },
        back: { to: "step1" },
        submit: {
          to: "submitting",
          guard: (ctx) => ctx.role.trim().length > 0,
        },
      },
    },
    submitting: {
      invoke: {
        run: submitProfile.from(({ ctx }) => ({ name: ctx.name, role: ctx.role })),
        onDone: { to: "done" },
        onError: {
          to: "step2",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    done: {},
  },
  view: ({ state, ctx, send, can }) => (
    <div>
      {state === "step1" && (
        <div>
          <input
            aria-label="Name"
            value={ctx.name}
            onInput={(e) => send("setName", e.currentTarget.value)}
          />
          <button disabled={!can("next")} onClick={() => send("next")}>
            Next
          </button>
        </div>
      )}
      {state === "step2" && (
        <div>
          <input
            aria-label="Role"
            value={ctx.role}
            onInput={(e) => send("setRole", e.currentTarget.value)}
          />
          {ctx.error && <p role="alert">{ctx.error}</p>}
          <button onClick={() => send("back")}>Back</button>
          <button disabled={!can("submit")} onClick={() => send("submit")}>
            Finish
          </button>
        </div>
      )}
      {state === "submitting" && <p>Submitting...</p>}
      {state === "done" && <p>Welcome, {ctx.name}!</p>}
    </div>
  ),
});
```

### 11.6 Search Box

```tsx
// SearchBox.polyph.tsx
import { component, t } from "polyph";

export const SearchBox = component("SearchBox", {
  props: {
    initialQuery: t.default(t.string(), ""),
    onSearch: t.event(t.string()),
  },
  events: { type: t.string(), clear: null },
  initial: "idle",
  ctx: (props) => ({ text: props.initialQuery }),
  states: {
    idle: {
      on: {
        type: {
          to: "debouncing",
          assign: (_, env) => ({ text: env.event }),
        },
        clear: {
          to: "idle",
          assign: () => ({ text: "" }),
        },
      },
    },
    debouncing: {
      on: {
        type: {
          to: "debouncing",
          assign: (_, env) => ({ text: env.event }),
        },
        clear: {
          to: "idle",
          assign: () => ({ text: "" }),
        },
      },
      after: {
        250: { to: "idle" },
      },
    },
  },
  view: ({ state, ctx, send, emit }) => (
    <div>
      <input
        type="search"
        aria-label="Search"
        value={ctx.text}
        placeholder="Search..."
        onInput={(e) => {
          const val = e.currentTarget.value;
          send("type", val);
          emit("onSearch", val);
        }}
      />
      {ctx.text.length > 0 && (
        <button
          onClick={() => {
            send("clear");
            emit("onSearch", "");
          }}
        >
          Clear
        </button>
      )}
      {state === "debouncing" && <span>Typing...</span>}
    </div>
  ),
});
```
