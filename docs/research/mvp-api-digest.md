# Polyph v0.1 MVP API Digest (1-Page Reference)

File extension: `*.polyph.tsx`. Always use `ctx` (never `context`).

## 1. Schemas (`t`)

```ts
import { t } from "@polyph/core";
// Primitives: t.string(), t.number(), t.int(), t.boolean(), t.date()
// Composites: t.array(s), t.object(shape), t.union(...s)
// Modifiers: t.optional(s), t.default(s, val)
// Events (for component props): t.event(payloadSchema?)
// Type inference: type Item = t.infer<typeof Item>;
```

## 2. Data Fetching (`defineApi` and `query`)

Raw `fetch` is valid only inside `defineApi` `run`.

```ts
export const listItems = defineApi.read({
  args: t.object({ page: t.default(t.int(), 1) }),
  returns: t.object({ items: t.array(Item), totalPages: t.int() }),
  run: async ({ page }) => {
    const res = await fetch(`/api/items?page=${page}`);
    if (!res.ok) throw new Error("Load failed");
    return res.json();
  },
});

export const saveItem = defineApi.write({
  args: Item,
  returns: Item,
  invalidates: [listItems], // optional
  optimistic: {
    query: listItems,
    args: () => ({ page: 1 }),
    apply: (d, a) => d,
  }, // optional
  run: async (args) => {
    /* fetch POST/PUT */
  },
});
```

In `view`, call `query(readEndpoint, args)` and handle all three states with `.match(...)`:

```tsx
const res = query(listItems, { page: ctx.page });
return res.match({
  loading: () => <p>Loading...</p>,
  error: (err, retry) => <button onClick={retry}>Retry: {err.message}</button>,
  ready: (data) => (
    <Each items={data.items} key={(x) => x.id}>
      {(x) => <li>{x.title}</li>}
    </Each>
  ),
});
```

Rules: Never pass `defineApi.write` to `query()`. Never store `query()` results in `ctx` or `store`.

## 3. Components and State Machines (`component`)

`view` runs once per instance and must be pure (no hooks, no `useEffect`, no `useState`, no `fetch`).

```tsx
export const MyForm = component("MyForm", {
  props: {
    initialName: t.default(t.string(), ""),
    onSaved: t.event(t.string()),
  },
  initial: "editing",
  ctx: (props) => ({ name: props.initialName, error: null as string | null }),
  states: {
    editing: {
      on: {
        setName: { assign: (_, env) => ({ name: env.event, error: null }) },
        submit: { to: "saving", guard: (ctx) => ctx.name.trim().length > 0 },
      },
    },
    saving: {
      enter: (ctx, env) => {
        /* optional */
      },
      exit: (ctx, env) => {
        /* optional */
      },
      invoke: {
        src: (ctx, env) => saveItem.run({ name: ctx.name }),
        onDone: { to: "saved" },
        onError: {
          to: "editing",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
      after: { 5000: { to: "editing" } },
    },
    saved: {},
  },
  view: ({ props, state, ctx, send, on, can, emit }) => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send("submit");
      }}
    >
      <input
        value={ctx.name}
        onInput={(e) => send("setName", e.currentTarget.value)}
      />
      {ctx.error && <p role="alert">{ctx.error}</p>}
      <button type="submit" disabled={!can("submit")}>
        Save
      </button>
      <button type="button" onClick={on("reset")}>
        Reset
      </button>
      {state === "saved" && (
        <button type="button" onClick={() => emit("onSaved", ctx.name)}>
          Done
        </button>
      )}
    </form>
  ),
});
```

Rules:

- Transitions are objects `{ to?, guard?, assign? }` (never `cond`, `target`, or `actions`).
- All callbacks receive `(ctx, env)` where `env = { props, event, error, stores, queries }`. Use `redirect` on a state for declarative post-transition navigation.
- `assign` returns a partial `ctx` object; never mutate `ctx` directly.
- Every `invoke` block MUST define `onError`.
- Use `on("event")` for direct JSX event props; use `send("event", payload?)` inside handler bodies. Never write `onClick={send("event")}`.
- `<Each items={arr} key={(item) => item.id}>{(item) => ...}</Each>` requires `key`.
- `<Boundary fallback={(err, reset) => ...} loading={...}>` catches render errors.

## 4. Stores (`store`, `uses`, `<Scope>`)

```ts
export const AuthStore = store("Auth", {
  initial: "guest",
  ctx: { token: null as string | null },
  persist: ["token"],
  states: {/* same machine syntax */},
});
```

Components bind stores with `uses: { auth: AuthStore }` and read `stores.auth` in `view` and `env`.
