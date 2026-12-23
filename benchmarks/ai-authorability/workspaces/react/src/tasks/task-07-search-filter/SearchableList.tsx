import { useContext, useEffect, useState } from "react";
import {
  QueryClient,
  QueryClientContext,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { searchItems } from "../../shared/api";
import styles from "./SearchableList.module.css";

type FilterStatus = "all" | "open" | "closed";

const DEBOUNCE_DELAY_MS = 200;

const FILTER_OPTIONS: { value: FilterStatus; label: string }[] = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
];

function SearchableListInner() {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [status, setStatus] = useState<FilterStatus>("all");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, DEBOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const { data, error, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ["search-items", debouncedQuery, status],
    queryFn: ({ signal }) =>
      searchItems({ q: debouncedQuery, status }, signal),
    retry: false,
  });

  return (
    <div className={styles.container}>
      <div className={styles.controls}>
        <input
          type="search"
          aria-label="Search items"
          className={styles.searchInput}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query.length > 0 && (
          <button
            type="button"
            className={styles.clearButton}
            onClick={() => setQuery("")}
          >
            Clear
          </button>
        )}
        <div className={styles.filters}>
          {FILTER_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={status === option.value}
              className={
                status === option.value
                  ? styles.filterButtonActive
                  : styles.filterButton
              }
              onClick={() => setStatus(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {isPending || (isFetching && !data) ? (
        <div role="status" className={styles.status}>
          Searching...
        </div>
      ) : isError ? (
        <div role="alert" className={styles.error}>
          <span>{error instanceof Error ? error.message : "Search failed"}</span>
          <button
            type="button"
            className={styles.retryButton}
            onClick={() => void refetch()}
          >
            Retry
          </button>
        </div>
      ) : !data || data.length === 0 ? (
        <p className={styles.empty}>No matching items.</p>
      ) : (
        <ul className={styles.list}>
          {data.map((item) => (
            <li key={item.id} className={styles.item}>
              <span className={styles.title}>{item.title}</span>
              <span className={styles.badge}>{item.status}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SearchableList() {
  const existingClient = useContext(QueryClientContext);
  const [fallbackClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  );

  if (existingClient) {
    return <SearchableListInner />;
  }

  return (
    <QueryClientProvider client={fallbackClient}>
      <SearchableListInner />
    </QueryClientProvider>
  );
}
