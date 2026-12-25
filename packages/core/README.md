# polyph

`polyph` provides the Polyph component runtime, app-scoped stores, fine-grained DOM renderer, and unified exports for schemas, machines, and queries.

## Exports

- `component(name, def)` — defines a stateful or stateless UI component with a run-once `view`, optional `stores` store bindings, `queries` endpoint bindings, `examples`, and `contract`.
- `store(name, def, options?)` — defines an app-scoped state machine with optional `persist` (`localStorage`) and cross-store event subscriptions.
- `<Scope stores>` — overrides bound stores for a component subtree.
- `<Each items key>` — reconciles keyed lists in place without recreating unchanged DOM nodes.
- `<Boundary fallback loading>` — catches render errors and shows optional loading fallbacks.
- `mount(view, options?)` — mounts a component tree, batches DOM updates in microtasks, exposes `snapshot()`, `log()`, `replay()`, `introspect()`, and `send()`, and runs `verify` and `contract.never` checks.
- `queries: { todos: listTodos.from(...) }` on a component — subscribes to read endpoints; `view` renders `queries.todos.match({ loading, error, ready })`. Calling `query(endpoint, args)` in `view` is deprecated _(Unreleased)_.
- `form`, `tasks` and `connect` on a component _(Unreleased)_ — typed forms, requests per row, and links to DOM libraries, timers and sockets.
- `mock(endpoint, value)`, `mock.error`, `mock.pending` _(Unreleased)_ — answers for `examples`.
- `lazy(load, options?)` _(Unreleased)_ — loads a route's page when it is first shown.
- `polyph/tsconfig.json` _(Unreleased)_ — TypeScript preset with Polyph's JSX types.
- `createQueryCache(options?)` — creates a `TanStackQueryCache` with optional `invalidationPolicy` (`"remove-inactive"` | `"refetch-all"` | `"stale-while-revalidate"`).
- `flush()` / `flushSync()` — flushes pending microtask DOM updates.
- `polyph/dom` — exposes the `dom-expressions` DOM runtime (`solid-js/web`).
- Re-exports `t` (`@polyph/schema`), `machine` (`@polyph/machine`), and `query` (`@polyph/query`).

## Example

```tsx
import { component, mount, t } from "polyph";

const Counter = component("Counter", {
  props: { initialCount: t.default(t.int(), 0) },
  events: { inc: null },
  initial: "ready",
  ctx: (props) => ({ count: props.initialCount }),
  states: {
    ready: {
      on: {
        inc: { assign: (ctx) => ({ count: ctx.count + 1 }) },
      },
    },
  },
  view: ({ ctx, send }) => (
    <div>
      <span>{ctx.count}</span>
      <button onClick={() => send("inc")}>Add</button>
    </div>
  ),
});

const app = mount(() => <Counter />, { verify: true });
await app.flush();
```
