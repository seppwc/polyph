<p align="center">
  <img src="./assets/logo.svg" alt="Polyph" width="420" />
</p>

Polyph is a TypeScript frontend framework built for AI to write.

## Why Polyph

**Verbosity is cheap and ambiguity is expensive.** AI coding agents write explicit code reliably, but implicit magic, hidden lifecycles, and multiple ways to do one task cause bugs. Polyph structures every layer around explicit, uniform primitives so models and humans always know where state, effects, data, and errors live.

## Core Principles

- **One way to do each thing:** Polyph uses one canonical pattern for state, data fetching, schemas, and views.
- **Machine-first state:** Every stateful component uses a finite statechart with serializable `ctx`.
- **Fine-grained DOM rendering:** `view` runs once per component instance over a `solid-js` and `dom-expressions` signal graph.
- **SolidJS ecosystem:** Component libraries made for Solid 1, such as Kobalte and Ark UI, work inside a `view`. See [Using SolidJS Libraries](./apps/docs/pages/docs/guides/solid-libraries.mdx).
- **Compiler-checked rules:** Strict single-file diagnostics (`POLYPHxxx`) include structured reasons and fixes.

## Packages

| Package | Purpose |
| --- | --- |
| `polyph` (`packages/core`) | Component runtime, stores (`store`, `<Scope>`), fine-grained DOM renderer (`<Each>`, `<Boundary>`, `mount`), and unified exports |
| `@polyph/cli` | `polyph` CLI for `polyph check`, `polyph test`, `polyph digest`, and `polyph new`, plus `polyph explain` and `polyph mcp` |
| `@polyph/compiler` | TypeScript Compiler API diagnostics (`POLYPHxxx`) and JSX-to-DOM Vite plugin |
| `@polyph/machine` | Declarative statechart runtime (`machine`) with `ctx`, `invoke`, `after`, and `trace` |
| `@polyph/query` | Typed API definitions (`query.read`, `query.write`) and query cache |
| `@polyph/schema` | Thin schema builder (`t`) with Standard Schema v1 interop |

## Quick Example

```tsx
import { component, mount, t } from "polyph";

export const Counter = component("Counter", {
  props: {
    initialCount: t.default(t.int(), 0),
  },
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

const app = mount(() => <Counter initialCount={1} />, { verify: true });
```

## Documentation

Read the [documentation](https://seppwc.github.io/polyph/docs), or start with the [tutorials](https://seppwc.github.io/polyph/docs/tutorials).

## Development

```bash
pnpm test
pnpm build
pnpm lint
pnpm typecheck
```

## CLI (`@polyph/cli`)

```bash
pnpm exec polyph new TodoCard --dir src/
pnpm exec polyph digest
pnpm exec polyph check src/ --strict
pnpm exec polyph test src/ --json
```
