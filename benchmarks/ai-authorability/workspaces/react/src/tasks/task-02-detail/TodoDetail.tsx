import { useContext, useState } from "react";
import {
  QueryClient,
  QueryClientContext,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { getTodo } from "../../shared/api";
import styles from "./TodoDetail.module.css";

export interface TodoDetailProps {
  id: string;
}

function TodoDetailInner({ id }: TodoDetailProps) {
  const { data, error, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ["todo", id],
    queryFn: ({ signal }) => getTodo(id, signal),
    retry: false,
  });

  if (isPending || (isFetching && !data)) {
    return (
      <div role="status" className={styles.status}>
        Loading todo...
      </div>
    );
  }

  if (isError) {
    const message = error instanceof Error ? error.message : "Todo not found";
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

  if (!data) {
    return null;
  }

  return (
    <article className={styles.article}>
      <h1 className={styles.title}>{data.title}</h1>
      <p className={styles.notes}>{data.notes}</p>
      <span className={data.done ? styles.completed : styles.pending}>
        {data.done ? "Completed" : "Pending"}
      </span>
    </article>
  );
}

export function TodoDetail(props: TodoDetailProps) {
  const existingClient = useContext(QueryClientContext);
  const [fallbackClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  );

  if (existingClient) {
    return <TodoDetailInner {...props} />;
  }

  return (
    <QueryClientProvider client={fallbackClient}>
      <TodoDetailInner {...props} />
    </QueryClientProvider>
  );
}
