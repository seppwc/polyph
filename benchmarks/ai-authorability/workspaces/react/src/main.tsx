import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { TodoList } from "./tasks/task-01-list/TodoList";
import { TodoDetail } from "./tasks/task-02-detail/TodoDetail";
import { EditTodoForm } from "./tasks/task-03-prefilled-edit/EditTodoForm";
import { TodoDeleteList } from "./tasks/task-04-optimistic-delete/TodoDeleteList";
import { OnboardingWizard } from "./tasks/task-05-wizard/OnboardingWizard";
import { GuardedApp } from "./tasks/task-06-guarded-route/GuardedApp";
import { SearchableList } from "./tasks/task-07-search-filter/SearchableList";

export function BenchmarkShowcase() {
  return (
    <main>
      <TodoList />
      <TodoDetail id="1" />
      <EditTodoForm todo={{ id: "1", title: "Sample", done: false }} />
      <TodoDeleteList />
      <OnboardingWizard />
      <GuardedApp initialPath="/login" />
      <SearchableList />
    </main>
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
