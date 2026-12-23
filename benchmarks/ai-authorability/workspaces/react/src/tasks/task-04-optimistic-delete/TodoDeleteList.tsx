import { useContext, useState } from "react";
import {
  QueryClient,
  QueryClientContext,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { type Todo, deleteTodo, listTodos } from "../../shared/api";
import styles from "./TodoDeleteList.module.css";

const TODOS_QUERY_KEY = ["todos"] as const;

function TodoDeleteListInner() {
  const queryClient = useQueryClient();

  const { data, error, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: TODOS_QUERY_KEY,
    queryFn: ({ signal }) => listTodos(signal),
    retry: false,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteTodo(id),
    onMutate: (id: string) => {
      void queryClient.cancelQueries({ queryKey: TODOS_QUERY_KEY });
      const previousTodos = queryClient.getQueryData<Todo[]>(TODOS_QUERY_KEY);
      queryClient.setQueryData<Todo[]>(TODOS_QUERY_KEY, (old) =>
        old ? old.filter((item) => item.id !== id) : [],
      );
      return { previousTodos };
    },
    onError: (_err, _id, context) => {
      if (context?.previousTodos) {
        queryClient.setQueryData(TODOS_QUERY_KEY, context.previousTodos);
      }
    },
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

  const deleteError =
    deleteMutation.isError && deleteMutation.error instanceof Error
      ? deleteMutation.error.message
      : deleteMutation.isError
        ? "Failed to delete todo"
        : null;

  return (
    <div className={styles.container}>
      {deleteError && (
        <div role="alert" className={styles.error}>
          {deleteError}
        </div>
      )}

      {!data || data.length === 0 ? (
        <p className={styles.empty}>No todos yet.</p>
      ) : (
        <ul className={styles.list}>
          {data.map((item) => (
            <li key={item.id} className={styles.item}>
              <span className={styles.title}>{item.title}</span>
              <button
                type="button"
                aria-label={`Delete ${item.title}`}
                className={styles.deleteButton}
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(item.id)}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TodoDeleteList() {
  const existingClient = useContext(QueryClientContext);
  const [fallbackClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  );

  if (existingClient) {
    return <TodoDeleteListInner />;
  }

  return (
    <QueryClientProvider client={fallbackClient}>
      <TodoDeleteListInner />
    </QueryClientProvider>
  );
}
