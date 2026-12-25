# AI-Authorability Benchmark Harness

This directory contains the controlled AI-authorability benchmark comparing **Polyph (with the CLI build loop)** against **React 18 + TanStack Query v5 + XState v5**.

Both arms use **CSS Modules (`*.module.css`)** for styling.

## Structure

- `tasks/spec.md`: Standardized 7-task UI specification shared by both arms.
- `workspaces/polyph/`: Polyph workspace (`polyph digest`, `polyph check --strict --json`, `polyph test --json`, `tsc --noEmit`).
- `workspaces/react/`: React + TanStack Query + XState workspace (`tsc --noEmit`, `vite build`).
- `eval/`: Independent adversarial Vitest suites (`polyph.eval.test.tsx`, `react.eval.test.tsx`) hidden from the authoring agents.
- `metrics/`: Metric recorder, LOC counter, hidden-bug classifier, and Markdown report generator.
- `results/`: Saved JSON evaluation outputs and `benchmark-v1.json`.

## Commands

```bash
# Run metric recorder unit tests
pnpm --filter @polyph/benchmark-ai-authorability test

# Run adversarial evaluation on Polyph arm
pnpm --filter @polyph/bench-polyph exec vitest run --dir ../../eval polyph.eval.test.tsx --reporter=json --outputFile=../../results/polyph-eval.json

# Run adversarial evaluation on React arm
pnpm --filter @polyph/bench-react exec vitest run --dir ../../eval react.eval.test.tsx --reporter=json --outputFile=../../results/react-eval.json

# Compute and save results/benchmark-v1.json + print summary
pnpm --filter @polyph/benchmark-ai-authorability report
```

## Keeping the Polyph arm runnable

The files in `workspaces/polyph/src/tasks/` are what the authoring agent wrote for v1. Later API changes only got the edits needed to compile, such as `events` declarations, so that the recorded line counts and results still describe that run. They do not show how to write these components today; see the example apps for that.

`benchmark-v1.json` holds one run per task with one model. Treat it as an anecdote: comparing API versions needs new runs, several per task and with more than one model.
