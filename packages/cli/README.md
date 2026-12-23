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
- `--strict`: Treat warnings (including `POLYPH540` query-status coverage) as errors.

### `polyph test [paths...] [options]`

Execute component `examples`, validate endpoint-keyed `mocks` against `returns` schemas (`POLYPH550`), check `POLYPH540` query-status coverage, and fuzz `contract.never` invariants with minimal counterexample shrinking.

- `--json`: Output a `PolyphTestReport` JSON object (`status`, `summary`, `results`, `failingExpectation`, `eventLog`).
- `--seed <n>`: Set a deterministic integer PRNG seed for contract fuzzing.
- `--fuzz-runs <n>`: Set the positive integer count of fuzz sequences per component.

### `polyph digest [paths...] [options]`

Emit a compact API digest of installed `polyph` and `@polyph/*` packages, UI primitives, and the app's `defineApi` endpoints, `routes`, and components grouped by directory.

- `--json`: Output a `PolyphDigest` JSON object instead of Markdown.

### `polyph new <Name> [options]`

Scaffold a `Name.polyph.tsx` component with valid `props`, `states`, `view`, and `examples` stubs.

- `--dir <path>`, `-d <path>`: Target directory for the scaffolded file.
- `--force`, `-f`: Overwrite an existing file.
- `--json`: Output `{ created, component, file }` as JSON.
