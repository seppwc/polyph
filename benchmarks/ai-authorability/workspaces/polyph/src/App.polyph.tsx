import { component, Each, t } from "polyph";
import styles from "./App.module.css";
import { TodoSchema } from "./shared/api";
import { TodoList } from "./tasks/task-01-list/TodoList.polyph";
import { TodoDetail } from "./tasks/task-02-detail/TodoDetail.polyph";
import { EditTodoForm } from "./tasks/task-03-prefilled-edit/EditTodoForm.polyph";
import { TodoDeleteList } from "./tasks/task-04-optimistic-delete/TodoDeleteList.polyph";
import { OnboardingWizard } from "./tasks/task-05-wizard/OnboardingWizard.polyph";
import { GuardedApp } from "./tasks/task-06-guarded-route/GuardedApp.polyph";
import { SearchableList } from "./tasks/task-07-search-filter/SearchableList.polyph";

const TASKS = [
  { id: "task-01", label: "1. List" },
  { id: "task-02", label: "2. Detail" },
  { id: "task-03", label: "3. Edit Form" },
  { id: "task-04", label: "4. Optimistic Delete" },
  { id: "task-05", label: "5. Wizard" },
  { id: "task-06", label: "6. Guarded Route" },
  { id: "task-07", label: "7. Search & Filter" },
];

export const App = component("BenchmarkApp", {
  events: { selectTask: t.string(), saved: TodoSchema },
  initial: "ready",
  ctx: {
    activeTask: "task-01",
    lastSaved: null as string | null,
  },
  states: {
    ready: {
      on: {
        selectTask: {
          assign: (_, env) => ({ activeTask: String(env.event ?? "task-01") }),
        },
        saved: {
          assign: (_, env) => ({
            lastSaved: JSON.stringify(env.event),
          }),
        },
      },
    },
  },
  view: ({ ctx, send }) => (
    <div class={styles.shell}>
      <header class={styles.header}>
        <h1 class={styles.title}>Polyph Benchmark Tasks</h1>
      </header>
      <nav class={styles.tabs} aria-label="Benchmark tasks">
        <Each items={TASKS} key={(item) => item.id}>
          {(item) => (
            <button
              type="button"
              class={ctx.activeTask === item.id ? styles.tabActive : styles.tab}
              onClick={() => send("selectTask", item.id)}
            >
              {item.label}
            </button>
          )}
        </Each>
      </nav>
      <main class={styles.panel}>
        {ctx.activeTask === "task-01" ? <TodoList /> : null}
        {ctx.activeTask === "task-02" ? <TodoDetail id="1" /> : null}
        {ctx.activeTask === "task-03" ? (
          <div>
            <EditTodoForm
              todo={{ id: "1", title: "Ship Polyph benchmark", done: false }}
              onSaved={(updated) => send("saved", updated)}
            />
            {ctx.lastSaved ? <p>Last saved: {ctx.lastSaved}</p> : null}
          </div>
        ) : null}
        {ctx.activeTask === "task-04" ? <TodoDeleteList /> : null}
        {ctx.activeTask === "task-05" ? <OnboardingWizard /> : null}
        {ctx.activeTask === "task-06" ? <GuardedApp initialPath="/dashboard" /> : null}
        {ctx.activeTask === "task-07" ? <SearchableList /> : null}
      </main>
    </div>
  ),
});
