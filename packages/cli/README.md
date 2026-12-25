# @polyph/cli

`@polyph/cli` provides the `polyph` CLI for static compiler checks and component verification on `*.polyph.tsx` files.

## Install

```bash
pnpm add -D @polyph/cli
# or
npm install -g @polyph/cli
```

## Commands

### `polyph check [paths...] [options]`

Run static TypeScript Compiler API diagnostics (`POLYPHxxx`) on `*.polyph.tsx` files.

- `--json`: Output an array of `PolyphDiagnostic` JSON objects.
- `--fix` _(Unreleased)_: Write the fixes marked `safe` to the files.
- `--strict`: Treat warnings (including `POLYPH540` query-status coverage) as errors.

### `polyph test [paths...] [options]`

Execute component `examples`, validate endpoint-keyed `mocks` against `returns` schemas (`POLYPH550`), check `POLYPH540` query-status coverage, and fuzz `contract.never` invariants with minimal counterexample shrinking.

- `--json`: Output a `PolyphTestReport` JSON object (`status`, `summary`, `results`, `failingExpectation`, `eventLog`).
- `--suggest` _(Unreleased)_: List states and transitions no example goes through, and draft examples for them.
- `--seed <n>`: Set a deterministic integer PRNG seed for contract fuzzing.
- `--fuzz-runs <n>`: Set the positive integer count of fuzz sequences per component.

### `polyph digest [paths...] [options]`

Emit a compact API digest of installed `polyph` and `@polyph/*` packages, UI primitives, and the app's `query` endpoints, `routes`, and components grouped by directory.

- `--json`: Output a `PolyphDigest` JSON object instead of Markdown.

- `--for <file>` _(Unreleased)_: Describe only what a file uses.
- `--write` _(Unreleased)_: Write `llms.txt` and a section of `AGENTS.md`.

### `polyph explain [code]` _(Unreleased)_

Explain a `POLYPHxxx` code, or list all of them.

### `polyph mcp` _(Unreleased)_

Serve these commands to coding agents as Model Context Protocol tools over standard input and output.

### `polyph new <Name> [options]`

Scaffold a `Name.polyph.tsx` component with valid `props`, `states`, `view`, and `examples` stubs.

- `--dir <path>`, `-d <path>`: Target directory for the scaffolded file.
- `--force`, `-f`: Overwrite an existing file.
- `--json`: Output `{ created, component, file }` as JSON.
