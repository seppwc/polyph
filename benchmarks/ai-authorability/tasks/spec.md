# AI-Authorability Benchmark: Standardized UI Tasks (v1)

Both arms (**Polyph** and **React + TanStack Query + XState**) must implement the same 7 UI tasks using **CSS Modules (`*.module.css`)** for styling.

Each task must use the shared API helpers in `src/shared/api.ts` (and `src/shared/session.ts` for Task 6).

---

## Task 1: `TodoList` (`task-01-list`)

- **Files**:
  - Polyph: `src/tasks/task-01-list/TodoList.polyph.tsx` + `TodoList.module.css`
  - React: `src/tasks/task-01-list/TodoList.tsx` + `TodoList.module.css`
- **Export**: `TodoList`
- **Requirements**:
  - Load todos via `listTodos`.
  - While loading: render an element with `role="status"` containing `"Loading todos..."`.
  - On error: render `role="alert"` showing the error message, plus a `<button type="button">Retry</button>` that retries the request.
  - When empty (`[]`): render `"No todos yet."`.
  - When ready with items: render a `<ul>` with one `<li>` per todo showing `item.title` and `"Done"` (if `item.done`) or `"Active"` (if not `item.done`).

---

## Task 2: `TodoDetail` (`task-02-detail`)

- **Files**:
  - Polyph: `src/tasks/task-02-detail/TodoDetail.polyph.tsx` + `TodoDetail.module.css`
  - React: `src/tasks/task-02-detail/TodoDetail.tsx` + `TodoDetail.module.css`
- **Export**: `TodoDetail`
- **Props**: `{ id: string }`
- **Requirements**:
  - Load todo detail via `getTodo` for `props.id` (refetch if `id` changes).
  - While loading: render `role="status"` containing `"Loading todo..."`.
  - On error: render `role="alert"` showing the error message, plus a `<button type="button">Retry</button>` that retries.
  - When ready: render `<article>` with `<h1>{item.title}</h1>`, `<p>{item.notes}</p>`, and status text `"Completed"` if `item.done` else `"Pending"`.

---

## Task 3: `EditTodoForm` (`task-03-prefilled-edit`)

- **Files**:
  - Polyph: `src/tasks/task-03-prefilled-edit/EditTodoForm.polyph.tsx` + `EditTodoForm.module.css`
  - React: `src/tasks/task-03-prefilled-edit/EditTodoForm.tsx` + `EditTodoForm.module.css`
- **Export**: `EditTodoForm`
- **Props**:
  - `todo`: `Todo` (`{ id: string; title: string; done: boolean }`)
  - `onSaved`: event/callback receiving the updated `Todo` (`t.event(TodoSchema)` in Polyph, `onSaved?: (todo: Todo) => void` in React)
- **Requirements**:
  - Prefill text input (`aria-label="Todo title"`) with `todo.title` and checkbox (`aria-label="Completed"`) with `todo.done`. Sync if `todo` prop changes.
  - Include a `<button type="button">Reset</button>` that restores `title` and `done` to `props.todo` and clears any error.
  - Include `<button type="submit">Save</button>` (shows `"Saving..."` while saving). Disabled when `title.trim().length === 0` or while saving.
  - Disable inputs while saving.
  - On submit: call `updateTodo` with `{ id: todo.id, title: trimmedOrCurrentTitle, done }`.
  - On success: emit/call `onSaved` with the returned `Todo`.
  - On failure: return to editing without losing the user's draft edits, and show `role="alert"` with the error message.

---

## Task 4: `TodoDeleteList` (`task-04-optimistic-delete`)

- **Files**:
  - Polyph: `src/tasks/task-04-optimistic-delete/TodoDeleteList.polyph.tsx` + `TodoDeleteList.module.css`
  - React: `src/tasks/task-04-optimistic-delete/TodoDeleteList.tsx` + `TodoDeleteList.module.css`
- **Export**: `TodoDeleteList`
- **Requirements**:
  - Load todos via `listTodos`.
  - Loading: `role="status"` `"Loading todos..."`. Error: `role="alert"` + `"Retry"` button. Empty: `"No todos yet."`.
  - Each item renders `item.title` and `<button type="button" aria-label={`Delete ${item.title}`}>Delete</button>`.
  - Clicking Delete optimistically removes the item from the list immediately (before `deleteTodo` resolves).
  - While a delete is in flight, disable delete buttons to prevent concurrent duplicate deletes.
  - If `deleteTodo` fails: roll back the item into the list and show `role="alert"` with the error message.

---

## Task 5: `OnboardingWizard` (`task-05-wizard`)

- **Files**:
  - Polyph: `src/tasks/task-05-wizard/OnboardingWizard.polyph.tsx` + `OnboardingWizard.module.css`
  - React: `src/tasks/task-05-wizard/OnboardingWizard.tsx` + `OnboardingWizard.module.css`
- **Export**: `OnboardingWizard`
- **Requirements**:
  - Step 1: `<input aria-label="Full name" />` and `<button type="button">Next</button>` (disabled when `name.trim().length === 0`).
  - Step 2: `<input aria-label="Role" />`, `<button type="button">Back</button>` (returns to Step 1 preserving both `name` and `role`), and `<button type="button">Finish</button>` (disabled when `role.trim().length === 0`).
  - Submitting: calls `submitProfile({ name, role })`, renders `role="status"` `"Submitting..."`.
  - On error: returns to Step 2 with `role="alert"` showing the error message, preserving `name` and `role`.
  - On success: renders `"Welcome, <name> (<role>)!"`.

---

## Task 6: `GuardedApp` (`task-06-guarded-route`)

- **Files**:
  - Polyph: `src/tasks/task-06-guarded-route/GuardedApp.polyph.tsx` + `GuardedApp.module.css`
  - React: `src/tasks/task-06-guarded-route/GuardedApp.tsx` + `GuardedApp.module.css`
- **Export**: `GuardedApp`
- **Props**: `{ initialPath?: string }` (defaults to `"/dashboard"` or `"/"`)
- **Requirements**:
  - Routes:
    - `/login`: renders `<h1>Sign in</h1>`, `<input aria-label="Email" />`, `<input type="password" aria-label="Password" />`, `<button type="submit">Sign in</button>`. Calls `loginUser`, shows `role="alert"` on error, disables submit while pending, and on success updates session and navigates to `/dashboard`.
    - `/dashboard` (guarded): if guest, redirects to `/login`. When authenticated, renders `<h1>Dashboard</h1>`, displays user email, and `<button type="button">Log out</button>` which logs out and navigates to `/login`.
    - `/`: redirects to `/dashboard` when authenticated or `/login` when guest.
    - `*`: renders `<h1>Page not found</h1>`.

---

## Task 7: `SearchableList` (`task-07-search-filter`)

- **Files**:
  - Polyph: `src/tasks/task-07-search-filter/SearchableList.polyph.tsx` + `SearchableList.module.css`
  - React: `src/tasks/task-07-search-filter/SearchableList.tsx` + `SearchableList.module.css`
- **Export**: `SearchableList`
- **Requirements**:
  - Search input (`type="search"`, `aria-label="Search items"`), `<button type="button">Clear</button>` (shown when query is non-empty, clears query), and filter buttons: `"All"`, `"Open"`, `"Closed"`.
  - Debounces text input by ~200ms before calling `searchItems({ q, status })`.
  - Ignores/cancels stale in-flight responses if query/filter changes before an earlier request resolves.
  - While loading: `role="status"` `"Searching..."`.
  - On error: `role="alert"` + `<button type="button">Retry</button>`.
  - When empty: `"No matching items."`.
  - When ready: `<ul>` with `<li>` showing `item.title` and `item.status`.
