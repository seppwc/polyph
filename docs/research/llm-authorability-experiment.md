# Pre-Compiler LLM Authorability Experiment

This document records the pre-compiler authorability experiment for Polyph v0.1 (`#9`).
It tests whether LLMs can author valid Polyph code from a compact 1-page API digest.

## 1. Experiment Setup

We gave three models the 1-page digest in `docs/research/mvp-api-digest.md`.
No model had access to the repository or compiler.
Each model implemented three components in both Polyph (`*.polyph.tsx`) and React (`*.tsx`):

1. `LoginForm`: email and password inputs, non-empty validation, `POST /api/login`, loading state, error alert, and `onSuccess` event.
2. `EditProfileForm`: prefilled `profile` prop, editing, reset to initial props, `PUT /api/profiles/:id`, saving state, error alert, and `onSaved` event.
3. `PaginatedUsers`: `GET /api/users?page=N&pageSize=10`, Previous and Next buttons, loading state, error retry, and empty state.

Models tested:

- Claude Sonnet 5.6 (`claude-sonnet-5-6-medium`)
- GPT 6.2 Sol (`gpt-6.2-sol-medium`)
- Gemini 4 Hydrogen (`gemini-4-hydrogen-medium`)

## 2. Summary of Results

| Model             | `LoginForm` (Polyph)                            | `EditProfileForm` (Polyph)                                 | `PaginatedUsers` (Polyph) |
| ----------------- | ----------------------------------------------- | ---------------------------------------------------------- | ------------------------- |
| Claude Sonnet 5.6 | Calls `env.props.onSuccess` in `enter`          | Calls `env.props.onSaved` in `enter`; spreads `editEvents` | Clean                     |
| GPT 6.2 Sol       | Calls `login.run()` in `onSubmit` (`POLYPH402`) | Calls `saveProfile.run()` in `onSubmit` (`POLYPH402`)      | Clean                     |
| Gemini 4 Hydrogen | Calls `env.props.onSuccess?.` in `enter`        | Calls `env.props.onSaved?.` in `enter`                     | Clean                     |

### Polyph vs React Comparison

In `PaginatedUsers`, all three models produced clean Polyph code on the first attempt.
None leaked `useEffect`, `useState`, or `fetch` inside `view`.
In React, all three models had to write manual `AbortController` cleanup, retry counter state, and loading/error flags.

In `LoginForm` and `EditProfileForm`, all three models struggled with one spec gap.
The digest showed `emit("eventName", payload)` only inside `view`.
Because `emit` was missing from `env` in `enter` and `onDone`, models could not emit an event automatically after `invoke` succeeded.

- Claude Sonnet 5.6 and Gemini 4 Hydrogen fell back to calling `env.props.onSuccess(...)` inside `enter`.
- They also stored the API response in `ctx` solely to read it in `enter`.
- GPT 6.2 Sol abandoned `invoke` completely and ran `await endpoint.run(...)` inside `view` `onSubmit` handlers so it could call `emit(...)` directly.

## 3. Failure-Mode Catalog

### F1: `async` API Calls in `view` Event Handlers (`POLYPH402`)

- **Observed in:** GPT 6.2 Sol (`LoginForm`, `EditProfileForm`).
- **Pattern:** `onSubmit={async (e) => { ... await saveProfile.run(draft); emit("onSaved", updated); }}`.
- **Cause:** React `handleSubmit` habit, plus missing `emit` in `env` for `onDone`/`enter`.
- **Compiler Rule:** `POLYPH402` (side effect or API call inside `view` or outside `invoke`).

### F2: Calling `env.props.onX(...)` as a Callback (`POLYPH560` / D29)

- **Observed in:** Claude Sonnet 5.6 and Gemini 4 Hydrogen (`LoginForm`, `EditProfileForm`).
- **Pattern:** `enter: (ctx, env) => { if (ctx.result) env.props.onSuccess(ctx.result); }`.
- **Cause:** React callback-prop habit, plus missing `emit` in `env`.
- **Compiler Rule:** `POLYPH560` (React callback-prop invocation on `env.props` instead of `emit`).

### F3: Dynamic Object Spread in `states[s].on`

- **Observed in:** Claude Sonnet 5.6 (`EditProfileForm`).
- **Pattern:** `on: { ...editEvents, submit: { ... } }`.
- **Cause:** JavaScript DRY habit for shared transitions across `editing` and `saved` states.
- **Impact:** Breaks single-file static AST inspection of state transitions.
- **Compiler Rule:** Flag non-literal spread in `states.*.on` (or inline transitions per state).

### F4: Unnecessary `ctx` Caching for `enter` Handoff (`POLYPH408` adjacent)

- **Observed in:** Claude Sonnet 5.6 and Gemini 4 Hydrogen (`LoginForm`, `EditProfileForm`).
- **Pattern:** Storing `session` or `savedProfile` in `ctx` during `onDone` only to pass it in `enter`.
- **Cause:** `onDone` did not have `emit`, so models staged the payload in `ctx` for `enter`.

## 4. `POLYPH560` Habit-Trap Updates

Based on this experiment and the MVP specification, `POLYPH560` should detect these React and XState habit traps:

1. **React hooks:** `useState`, `useEffect`, `useMemo`, `useCallback`, `useRef`, `useReducer`, `useContext`, `createContext`.
2. **React list rendering:** `.map(...)` returning JSX inside `view` instead of `<Each items={...} key={...}>`.
3. **React callback props:** Calling `env.props.on*(...)` or `props.on*(...)` instead of `emit("on*", payload)`.
4. **React async submit handlers:** `async` JSX handlers calling `*.run(...)` instead of machine `invoke` (`POLYPH402` + `POLYPH560`).
5. **XState v4/v5 keys:** `cond`, `services`, `actions`, `target`, `context`, `createMachine`, and `assign(...)` function calls.

## 5. Spec Recommendation

Expose `emit` on `env` (`env = { props, event, error, nav, emit }`) for `enter`, `exit`, `onDone`, and `onError`.
That single change removes the root cause of F1, F2, and F4.
