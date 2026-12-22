import { describe, expect, it, vi } from "vitest";
import { machine } from "@polyph/machine";
import { SchemaError, t, type StandardSchemaV1 } from "@polyph/schema";
import {
  createQueryCache,
  defineApi,
  getDefaultQueryCache,
  query,
  setDefaultQueryCache,
  type QueryResult,
} from "./index";

const Todo = t.object({
  id: t.string(),
  title: t.string(),
  done: t.boolean(),
});

// eslint-disable-next-line no-redeclare
type Todo = t.infer<typeof Todo>;

function flushPromises(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("@polyph/query", () => {
  it("generates stable cache keys regardless of arg key order or schema defaults", () => {
    const cache = createQueryCache();

    const searchTodos = defineApi.read({
      args: t.object({
        filter: t.default(t.string(), "all"),
        page: t.default(t.int(), 1),
      }),
      returns: t.array(Todo),
      run: async () => [],
    });

    const otherEndpoint = defineApi.read({
      args: t.object({
        filter: t.default(t.string(), "all"),
        page: t.default(t.int(), 1),
      }),
      returns: t.array(Todo),
      run: async () => [],
    });

    const k1 = cache.getCacheKey(searchTodos, {});
    const k2 = cache.getCacheKey(searchTodos, { page: 1, filter: "all" });
    const k3 = cache.getCacheKey(searchTodos, { filter: "all", page: 1 });
    const k4 = cache.getCacheKey(otherEndpoint, {});

    expect(k1).toBe(k2);
    expect(k2).toBe(k3);
    expect(k1).not.toBe(k4);
  });

  it("rejects passing a write endpoint to query() at type-check and runtime", () => {
    const cache = createQueryCache();

    const createTodo = defineApi.write({
      args: t.object({ title: t.string() }),
      returns: Todo,
      run: async ({ title }) => ({ id: "1", title, done: false }),
    });

    expect(() => {
      // @ts-expect-error write endpoints must not be passed to query()
      return cache.query(createTodo, { title: "Test" });
    }).toThrow(/POLYPH511/);

    expect(() => {
      // @ts-expect-error write endpoints must not be passed to top-level query()
      return query(createTodo, { title: "Test" });
    }).toThrow(/POLYPH511/);
  });

  it("returns tagged union states and enforces exhaustive .match()", async () => {
    const cache = createQueryCache();
    const d = deferred<Todo[]>();

    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(Todo),
      run: () => d.promise,
    });

    const loadingRes = cache.query(listTodos, {});
    expect(loadingRes.status).toBe("loading");
    expect(loadingRes.data).toBeUndefined();
    expect(loadingRes.error).toBeNull();
    expect(
      loadingRes.match({
        loading: () => "loading-ui",
        error: (err) => `error:${err.message}`,
        ready: (items) => `ready:${items.length}`,
      }),
    ).toBe("loading-ui");

    expect(() =>
      // @ts-expect-error missing error and ready handlers
      loadingRes.match({
        loading: () => "loading-ui",
      }),
    ).toThrow(/POLYPH510/);

    d.resolve([{ id: "1", title: "Ship query", done: true }]);
    await flushPromises();

    const readyRes = cache.query(listTodos, {});
    expect(readyRes.status).toBe("ready");
    expect(readyRes.data).toEqual([{ id: "1", title: "Ship query", done: true }]);
    expect(readyRes.error).toBeNull();
    expect(
      readyRes.match({
        loading: () => "loading-ui",
        error: (err) => `error:${err.message}`,
        ready: (items) => `ready:${items[0]?.title}`,
      }),
    ).toBe("ready:Ship query");
  });

  it("handles error state and retry() transition back to ready", async () => {
    const cache = createQueryCache();
    let shouldFail = true;

    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(Todo),
      run: async () => {
        if (shouldFail) {
          throw new Error("Network down");
        }
        return [{ id: "1", title: "Recovered", done: false }];
      },
    });

    const initial = cache.query(listTodos, {});
    expect(initial.status).toBe("loading");
    await flushPromises();

    const errRes = cache.query(listTodos, {});
    expect(errRes.status).toBe("error");
    expect(errRes.error?.message).toBe("Network down");

    const renderedError = errRes.match({
      loading: () => "loading",
      error: (err, retry) => {
        shouldFail = false;
        retry();
        return `err:${err.message}`;
      },
      ready: () => "ready",
    });
    expect(renderedError).toBe("err:Network down");

    const retryingRes = cache.query(listTodos, {});
    expect(retryingRes.status).toBe("loading");

    await flushPromises();
    const recoveredRes = cache.query(listTodos, {});
    expect(recoveredRes.status).toBe("ready");
    expect(recoveredRes.data).toEqual([
      { id: "1", title: "Recovered", done: false },
    ]);
  });

  it("deduplicates concurrent requests for the same endpoint and args", async () => {
    const cache = createQueryCache();
    const d = deferred<Todo[]>();
    const runSpy = vi.fn(() => d.promise);

    const listTodos = defineApi.read({
      args: t.object({ filter: t.default(t.string(), "all") }),
      returns: t.array(Todo),
      run: runSpy,
    });

    const r1 = cache.query(listTodos, {});
    const r2 = cache.query(listTodos, { filter: "all" });

    expect(r1.status).toBe("loading");
    expect(r2.status).toBe("loading");
    expect(runSpy).toHaveBeenCalledTimes(1);

    d.resolve([{ id: "1", title: "Deduped", done: false }]);
    await flushPromises();

    expect(cache.query(listTodos, {}).status).toBe("ready");
    expect(runSpy).toHaveBeenCalledTimes(1);
  });

  it("supports endpoint-scoped and arg-scoped invalidates", async () => {
    const cache = createQueryCache();
    let todosDb: Todo[] = [
      { id: "1", title: "First", done: false },
      { id: "2", title: "Second", done: false },
    ];

    const listTodos = defineApi.read({
      args: t.object({ filter: t.default(t.string(), "all") }),
      returns: t.array(Todo),
      run: async ({ filter }) =>
        filter === "done" ? todosDb.filter((x) => x.done) : todosDb,
    });

    const getTodo = defineApi.read({
      args: t.object({ id: t.string() }),
      returns: Todo,
      run: async ({ id }) => {
        const found = todosDb.find((x) => x.id === id);
        if (!found) throw new Error("Not found");
        return found;
      },
    });

    const getTodoSpy = vi.fn(getTodo.run);
    const trackedGetTodo = defineApi.read({
      args: t.object({ id: t.string() }),
      returns: Todo,
      run: ({ id }) => getTodoSpy({ id }),
    });

    const toggleTodo = defineApi.write({
      args: t.object({ id: t.string() }),
      returns: Todo,
      invalidates: [
        listTodos,
        { query: trackedGetTodo, args: ({ id }) => ({ id }) },
      ],
      run: async ({ id }) => {
        todosDb = todosDb.map((item) =>
          item.id === id ? { ...item, done: !item.done } : item,
        );
        return todosDb.find((x) => x.id === id)!;
      },
    });

    const listAllSnapshots: Array<QueryResult<Todo[]>> = [];
    const listDoneSnapshots: Array<QueryResult<Todo[]>> = [];
    const todo1Snapshots: Array<QueryResult<Todo>> = [];
    const todo2Snapshots: Array<QueryResult<Todo>> = [];

    const unsub1 = cache.subscribe(listTodos, {}, (res) =>
      listAllSnapshots.push(res),
    );
    const unsub2 = cache.subscribe(listTodos, { filter: "done" }, (res) =>
      listDoneSnapshots.push(res),
    );
    const unsub3 = cache.subscribe(trackedGetTodo, { id: "1" }, (res) =>
      todo1Snapshots.push(res),
    );
    const unsub4 = cache.subscribe(trackedGetTodo, { id: "2" }, (res) =>
      todo2Snapshots.push(res),
    );

    await flushPromises();
    expect(getTodoSpy).toHaveBeenCalledTimes(2);
    expect(listDoneSnapshots.at(-1)?.data).toEqual([]);

    await toggleTodo.run({ id: "1" }, { cache });
    await flushPromises();

    // Endpoint-scoped invalidation refreshed both listTodos variants
    expect(listAllSnapshots.at(-1)?.data?.[0]?.done).toBe(true);
    expect(listDoneSnapshots.at(-1)?.data).toEqual([
      { id: "1", title: "First", done: true },
    ]);

    // Arg-scoped invalidation refreshed id="1" but NOT id="2"
    expect(todo1Snapshots.at(-1)?.data?.done).toBe(true);
    expect(getTodoSpy).toHaveBeenCalledTimes(3);
    expect(getTodoSpy).toHaveBeenLastCalledWith({ id: "1" });
    expect(todo2Snapshots.at(-1)?.data?.done).toBe(false);

    unsub1();
    unsub2();
    unsub3();
    unsub4();
  });

  it("applies optimistic updates immediately and rolls back on error", async () => {
    const cache = createQueryCache();
    let todosDb: Todo[] = [
      { id: "1", title: "Keep me", done: false },
      { id: "2", title: "Delete me", done: false },
    ];

    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(Todo),
      run: async () => todosDb,
    });

    const d = deferred<{ deletedId: string }>();

    const deleteTodo = defineApi.write({
      args: t.object({ id: t.string() }),
      returns: t.object({ deletedId: t.string() }),
      invalidates: [listTodos],
      optimistic: {
        query: listTodos,
        args: () => ({}),
        apply: (items, { id }) => items.filter((item) => item.id !== id),
      },
      run: () => d.promise,
    });

    await cache.fetchQuery(listTodos, {});
    expect(cache.getQueryData(listTodos, {})).toHaveLength(2);

    const writePromise = deleteTodo.run({ id: "2" }, { cache });
    // Flush microtask for cancelQueries
    await flushPromises();

    // Optimistic update applied while request is in flight
    expect(cache.getQueryData(listTodos, {})).toEqual([
      { id: "1", title: "Keep me", done: false },
    ]);

    // Server fails -> automatic rollback
    d.reject(new Error("Delete failed"));
    await expect(writePromise).rejects.toThrow("Delete failed");

    expect(cache.getQueryData(listTodos, {})).toEqual([
      { id: "1", title: "Keep me", done: false },
      { id: "2", title: "Delete me", done: false },
    ]);
  });

  it("integrates optimistic rollback with machine invoke onError", async () => {
    const prevDefault = getDefaultQueryCache();
    const cache = createQueryCache();
    setDefaultQueryCache(cache);

    try {
      const listTodos = defineApi.read({
        args: t.object({}),
        returns: t.array(Todo),
        run: async () => [
          { id: "1", title: "Task 1", done: false },
          { id: "2", title: "Task 2", done: false },
        ],
      });

      const d = deferred<{ deletedId: string }>();

      const deleteTodo = defineApi.write({
        args: t.object({ id: t.string() }),
        returns: t.object({ deletedId: t.string() }),
        invalidates: [listTodos],
        optimistic: {
          query: listTodos,
          args: () => ({}),
          apply: (items, { id }) => items.filter((item) => item.id !== id),
        },
        run: () => d.promise,
      });

      await cache.fetchQuery(listTodos, {});

      const m = machine({
        initial: "idle",
        ctx: { id: "2", error: null as string | null },
        states: {
          idle: {
            on: {
              remove: { to: "deleting" },
            },
          },
          deleting: {
            invoke: {
              src: (ctx: { id: string; error: string | null }) =>
                deleteTodo.run({ id: ctx.id }),
              onDone: { to: "idle", assign: () => ({ error: null }) },
              onError: {
                to: "idle",
                assign: (
                  _ctx: { id: string; error: string | null },
                  env: { error?: Error },
                ) => ({
                  error: env.error?.message ?? "Unknown error",
                }),
              },
            },
          },
        },
      });

      m.send("remove");
      expect(m.state).toBe("deleting");

      await flushPromises();
      expect(cache.getQueryData(listTodos, {})).toEqual([
        { id: "1", title: "Task 1", done: false },
      ]);

      d.reject(new Error("Server rejected delete"));
      await flushPromises();

      expect(m.state).toBe("idle");
      expect(m.ctx.error).toBe("Server rejected delete");
      expect(cache.getQueryData(listTodos, {})).toEqual([
        { id: "1", title: "Task 1", done: false },
        { id: "2", title: "Task 2", done: false },
      ]);
    } finally {
      setDefaultQueryCache(prevDefault);
    }
  });

  it("validates args and returns with Standard Schema v1 validators", async () => {
    const cache = createQueryCache();

    const externalStringSchema: StandardSchemaV1<string, string> = {
      "~standard": {
        version: 1,
        vendor: "custom-test",
        validate(value) {
          if (typeof value === "string" && value.length > 0) {
            return { value };
          }
          return { issues: [{ message: "Non-empty string required" }] };
        },
      },
    };

    const getGreeting = defineApi.read({
      args: externalStringSchema,
      returns: t.object({ message: t.string() }),
      run: async (name) => ({ message: `Hello, ${name}` }),
    });

    expect(() => cache.query(getGreeting, "")).toThrow(SchemaError);

    const data = await cache.fetchQuery(getGreeting, "Ada");
    expect(data).toEqual({ message: "Hello, Ada" });
  });
});
