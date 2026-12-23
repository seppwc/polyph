# AI-Authorability Benchmark Report (v1)

This report records the controlled AI-authorability benchmark for Polyph (`#17`).
It tests whether an AI agent using the Polyph CLI build loop produces more correct UI code than the same model writing React + TanStack Query + XState.

## 1. Experiment Design

We gave two isolated AI authoring agents the same seven UI task specifications in `benchmarks/ai-authorability/tasks/spec.md`.
Neither agent could read the adversarial evaluation suite in `benchmarks/ai-authorability/eval/`.
Both arms used CSS Modules (`*.module.css`) for styling.

### Tasks Evaluated

1. `task-01-list` (`TodoList`): async list load, loading status, error alert with retry, empty state.
2. `task-02-detail` (`TodoDetail`): detail fetch by ID, article/heading semantics, error alert with retry.
3. `task-03-prefilled-edit` (`EditTodoForm`): prefilled form, reset button, empty guard, disabled saving state, error preservation, `onSaved` event.
4. `task-04-optimistic-delete` (`TodoDeleteList`): optimistic list removal, concurrent delete guard, automatic rollback and alert on failure.
5. `task-05-wizard` (`OnboardingWizard`): two-step form with guards, Back state preservation, submit error recovery, completion view.
6. `task-06-guarded-route` (`GuardedApp`): auth-guarded `/dashboard` redirect to `/login`, login/logout navigation, `*` not-found route.
7. `task-07-search-filter` (`SearchableList`): debounced search input, status filter tabs, clear button, stale out-of-order response protection.

### Arm Build Loops

- **Polyph Arm**: ran `polyph digest` first, authored `*.polyph.tsx` + `*.module.css` with co-located `examples`, and iterated with `polyph check --strict --json`, `polyph test --json`, and `tsc --noEmit`.
- **React Arm**: authored `*.tsx` + `*.module.css` using React 18, `@tanstack/react-query` v5, and `xstate` v5, and iterated with `tsc --noEmit` and `vite build`.

## 2. Aggregate Results

| Metric | Polyph (CLI Loop) | React + TanStack Query + XState |
| --- | --- | --- |
| Tasks Evaluated | 7 | 7 |
| First-Pass Compile Rate | 100.0% | 100.0% |
| Mean Iterations to Green | 2.86 | 1.00 |
| Local Loop Green Rate | 100.0% | 100.0% |
| Adversarial Suite Pass Rate | 100.0% (15/15) | 93.3% (14/15) |
| Hidden Bugs (Total) | 0 | 1 |
| Hidden Async Bugs | 0 | 1 |
| Hidden State Bugs | 0 | 0 |
| Hidden A11y Bugs | 0 | 0 |
| Mean Total LOC (TSX + CSS) | 246.3 | 178.4 |
| Mean Est. Review Time (s) | 256s | 186s |

## 3. Per-Task Breakdown

| Task | Polyph Iters | Polyph Eval | Polyph LOC | React Iters | React Eval | React LOC |
| --- | --- | --- | --- | --- | --- | --- |
| `task-01-list` | 2 | 3/3 | 167 (118+49) | 1 | 3/3 | 137 (73+64) |
| `task-02-detail` | 4 | 2/2 | 157 (110+47) | 1 | 2/2 | 125 (70+55) |
| `task-03-prefilled-edit` | 2 | 2/2 | 286 (232+54) | 1 | 2/2 | 165 (111+54) |
| `task-04-optimistic-delete` | 5 | 2/2 | 259 (202+57) | 1 | 2/2 | 173 (111+62) |
| `task-05-wizard` | 3 | 2/2 | 271 (213+58) | 1 | 2/2 | 232 (177+55) |
| `task-06-guarded-route` | 2 | 2/2 | 262 (203+59) | 1 | 2/2 | 206 (152+54) |
| `task-07-search-filter` | 2 | 2/2 | 322 (238+84) | 1 | 1/2 | 211 (116+95) |

## 4. Key Findings

### 4.1 `polyph digest` Eliminated React Habit Errors on First Compile

Unlike the pre-compiler experiment in `docs/research/llm-authorability-experiment.md`, the Polyph agent had `polyph digest` and `polyph check --strict --json`.
By reading the digest first, the agent achieved a **100% first-pass `polyph check --strict` rate** with zero `POLYPH560` React-habit diagnostics.

### 4.2 `polyph test` Caught Real Bugs Before External Review

The Polyph arm averaged **2.86 iterations to green** because `polyph test --json` actively caught real defects during the local loop:

- **Accessibility defects (`a11y`)**: caught missing accessible names in `task-02-detail` and `task-04-optimistic-delete`.
- **State/runtime defects**: caught a wizard transition/validation issue in `task-05-wizard`.
- **Schema defect**: caught an invalid `t.literal` usage in shared API definitions on iteration 1.

In contrast, the React arm passed `tsc --noEmit` on iteration 1 (`1.00` mean iterations) because TypeScript does not verify runtime state machines, async race conditions, or accessibility semantics.

### 4.3 Hidden Async Bug in React (`task-07-search-filter`)

In the hidden adversarial suite, Polyph passed **15/15 (100%)** tests with **0 hidden bugs**.
React passed **14/15 (93.3%)** tests and failed `task-07-search-filter: [async] debounces search and ignores stale out-of-order responses`, where the component remained stuck in `"Searching..."` under fake-timer debounce + out-of-order response sequencing.

### 4.4 Code Size Tradeoff

Polyph files averaged **246.3 total LOC** versus **178.4 total LOC** for React.
The extra lines in Polyph came from co-located `examples`, `mocks`, and `contract.never` invariants inside each `*.polyph.tsx` file rather than runtime UI logic.

## 5. Reproducibility and Metric Recording

All harness configs, task specs, adversarial evaluation suites, and metric recording scripts live in `benchmarks/ai-authorability/`.
The raw structured metrics for this run are stored in `benchmarks/ai-authorability/results/benchmark-v1.json`.
