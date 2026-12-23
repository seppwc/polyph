import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import styles from "./App.module.css";
import { TodoList } from "./tasks/task-01-list/TodoList";
import { TodoDetail } from "./tasks/task-02-detail/TodoDetail";
import { EditTodoForm } from "./tasks/task-03-prefilled-edit/EditTodoForm";
import { TodoDeleteList } from "./tasks/task-04-optimistic-delete/TodoDeleteList";
import { OnboardingWizard } from "./tasks/task-05-wizard/OnboardingWizard";
import { GuardedApp } from "./tasks/task-06-guarded-route/GuardedApp";
import { SearchableList } from "./tasks/task-07-search-filter/SearchableList";

const TASKS = [
  { id: "task-01", label: "1. List" },
  { id: "task-02", label: "2. Detail" },
  { id: "task-03", label: "3. Edit Form" },
  { id: "task-04", label: "4. Optimistic Delete" },
  { id: "task-05", label: "5. Wizard" },
  { id: "task-06", label: "6. Guarded Route" },
  { id: "task-07", label: "7. Search & Filter" },
] as const;

const queryClient = new QueryClient();

export function BenchmarkShowcase() {
  const [activeTask, setActiveTask] = useState<string>("task-01");
  const [lastSaved, setLastSaved] = useState<string | null>(null);

  return (
    <QueryClientProvider client={queryClient}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <h1 className={styles.title}>React Benchmark Tasks</h1>
        </header>
        <nav className={styles.tabs} aria-label="Benchmark tasks">
          {TASKS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={
                activeTask === item.id ? styles.tabActive : styles.tab
              }
              onClick={() => setActiveTask(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <main className={styles.panel}>
          {activeTask === "task-01" && <TodoList />}
          {activeTask === "task-02" && <TodoDetail id="1" />}
          {activeTask === "task-03" && (
            <div>
              <EditTodoForm
                todo={{ id: "1", title: "Ship Polyph benchmark", done: false }}
                onSaved={(updated) => setLastSaved(JSON.stringify(updated))}
              />
              {lastSaved && <p>Last saved: {lastSaved}</p>}
            </div>
          )}
          {activeTask === "task-04" && <TodoDeleteList />}
          {activeTask === "task-05" && <OnboardingWizard />}
          {activeTask === "task-06" && <GuardedApp initialPath="/dashboard" />}
          {activeTask === "task-07" && <SearchableList />}
        </main>
      </div>
    </QueryClientProvider>
  );
}

const rootElement = document.getElementById("root");
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <BenchmarkShowcase />
    </StrictMode>,
  );
}
