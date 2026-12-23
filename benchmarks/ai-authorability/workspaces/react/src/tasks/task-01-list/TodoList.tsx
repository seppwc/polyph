import { useContext, useState } from "react";
import {
  QueryClient,
  QueryClientContext,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { listTodos } from "../../shared/api";
import styles from "./TodoList.module.css";

function TodoListInner() {
  const { data, error, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ["todos"],
    queryFn: ({ signal }) => listTodos(signal),
    retry: false,
  });

  if (isPending || (isFetching && !data)) {
    return (
      <div role="status" className={styles.status}>
        Loading todos...
      </div>
    );
  }

  if (isError) {
    const message =
      error instanceof Error ? error.message : "Failed to load todos";
    return (
      <div role="alert" className={styles.error}>
        <span>{message}</span>
        <button
          type="button"
          className={styles.retryButton}
          onClick={() => void refetch()}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data || data.length === 0) {
    return <p className={styles.empty}>No todos yet.</p>;
  }

  return (
    <div className={styles.container}>
      <ul className={styles.list}>
        {data.map((item) => (
          <li key={item.id} className={styles.item}>
            <span className={styles.title}>{item.title}</span>
            <span className={item.done ? styles.done : styles.active}>
              {item.done ? "Done" : "Active"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TodoList() {
  const existingClient = useContext(QueryClientContext);
  const [fallbackClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  );

  if (existingClient) {
    return <TodoListInner />;
  }

  return (
    <QueryClientProvider client={fallbackClient}>
      <TodoListInner />
    </QueryClientProvider>
  );
}
