import { type FormEvent, useContext, useEffect, useState } from "react";
import {
  QueryClient,
  QueryClientContext,
  QueryClientProvider,
  useMutation,
} from "@tanstack/react-query";
import { type Todo, updateTodo } from "../../shared/api";
import styles from "./EditTodoForm.module.css";

export interface EditTodoFormProps {
  todo: Todo;
  onSaved?: (todo: Todo) => void;
}

function EditTodoFormInner({ todo, onSaved }: EditTodoFormProps) {
  const [title, setTitle] = useState(todo.title);
  const [done, setDone] = useState(todo.done);

  const {
    mutate,
    reset: resetMutation,
    isPending,
    isError,
    error,
  } = useMutation({
    mutationFn: updateTodo,
    onSuccess: (updated) => {
      onSaved?.(updated);
    },
  });

  useEffect(() => {
    setTitle(todo.title);
    setDone(todo.done);
    resetMutation();
  }, [todo.id, todo.title, todo.done, resetMutation]);

  const handleReset = () => {
    setTitle(todo.title);
    setDone(todo.done);
    resetMutation();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (trimmed.length === 0 || isPending) {
      return;
    }
    mutate({ id: todo.id, title: trimmed, done });
  };

  const errorMessage =
    isError && error instanceof Error
      ? error.message
      : isError
        ? "Failed to update todo"
        : null;

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <div className={styles.field}>
        <input
          type="text"
          aria-label="Todo title"
          className={styles.input}
          value={title}
          disabled={isPending}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>

      <label className={styles.checkboxField}>
        <input
          type="checkbox"
          aria-label="Completed"
          checked={done}
          disabled={isPending}
          onChange={(event) => setDone(event.target.checked)}
        />
        <span>Completed</span>
      </label>

      {errorMessage && (
        <div role="alert" className={styles.error}>
          {errorMessage}
        </div>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.resetButton}
          disabled={isPending}
          onClick={handleReset}
        >
          Reset
        </button>
        <button
          type="submit"
          className={styles.saveButton}
          disabled={isPending || title.trim().length === 0}
        >
          {isPending ? "Saving..." : "Save"}
        </button>
      </div>
    </form>
  );
}

export function EditTodoForm(props: EditTodoFormProps) {
  const existingClient = useContext(QueryClientContext);
  const [fallbackClient] = useState(() => new QueryClient());

  if (existingClient) {
    return <EditTodoFormInner {...props} />;
  }

  return (
    <QueryClientProvider client={fallbackClient}>
      <EditTodoFormInner {...props} />
    </QueryClientProvider>
  );
}
