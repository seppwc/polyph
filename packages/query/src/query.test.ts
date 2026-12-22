import { QueryClient } from "@tanstack/query-core";
import { describe, expect, it, vi } from "vitest";
import { machine } from "@polyph/machine";
import { SchemaError, t, type StandardSchemaV1 } from "@polyph/schema";
import {
  createQueryCache,
  createTanStackQueryCache,
  defineApi,
  getDefaultQueryCache,
  query,
  setDefaultQueryCache,
  type QueryResult,
} from "./index";

const TodoSchema = t.object({
  id: t.string(),
  title: t.string(),
  done: t.boolean(),
});

type Todo = t.infer<typeof TodoSchema>;

describe("@polyph/query", () => {
  it("generates the same cache key regardless of arg key order or schema defaults", () => {
    const cache = createQueryCache();
    const searchTodos = defineApi.read({
      args: t.object({
        filter: t.default(t.string(), "all"),
        page: t.default(t.int(), 1),
      }),
      returns: t.array(TodoSchema),
      run: async () => [],
    });

    const fromDefaults = cache.getCacheKey(searchTodos, {});
    const reversedOrder = cache.getCacheKey(searchTodos, {
      page: 1,
      filter: "all",
    });
    const explicitOrder = cache.getCacheKey(searchTodos, {
      filter: "all",
      page: 1,
    });

    expect(fromDefaults).toBe(reversedOrder);
    expect(reversedOrder).toBe(explicitOrder);
  });

  it("generates distinct cache keys for different endpoints with identical schemas", () => {
    const cache = createQueryCache();
    const args = t.object({ filter: t.default(t.string(), "all") });
    const first = defineApi.read({
      args,
      returns: t.array(TodoSchema),
      run: async () => [],
    });
    const second = defineApi.read({
      args,
      returns: t.array(TodoSchema),
      run: async () => [],
    });

    const k1 = cache.getCacheKey(first, {});
    const k2 = cache.getCacheKey(second, {});

    expect(k1).not.toBe(k2);
  });

  it("rejects passing a write endpoint to cache.query() with POLYPH511", () => {
    const cache = createQueryCache();
    const createTodo = makeCreateTodo();

    expect(() => {
      // @ts-expect-error write endpoints must not be passed to cache.query()
      return cache.query(createTodo, { title: "Test" });
    }).toThrow(/POLYPH511/);
  });

  it("rejects passing a write endpoint to top-level query() with POLYPH511", () => {
    const createTodo = makeCreateTodo();

    expect(() => {
      // @ts-expect-error write endpoints must not be passed to top-level query()
      return query(createTodo, { title: "Test" });
    }).toThrow(/POLYPH511/);
  });

  it.each([null, undefined, "not-an-endpoint"])(
    "rejects non-read endpoint value %s with POLYPH511",
    (invalidEndpoint) => {
      const cache = createQueryCache();

      expect(() =>
        cache.query(invalidEndpoint as never, {}),
      ).toThrow(/POLYPH511/);
    },
  );

  it("returns loading state and invokes loading() handler in .match()", () => {
    const cache = createQueryCache();
    const d = deferred<Todo[]>();
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(TodoSchema),
      run: () => d.promise,
    });

    const result = cache.query(listTodos, {});

    expect(result.status).toBe("loading");
    expect(result.data).toBeUndefined();
    expect(result.error).toBeNull();
    expect(
      result.match({
        loading: () => "loading-ui",
        error: (err) => `error:${err.message}`,
        ready: (items) => `ready:${items.length}`,
      }),
    ).toBe("loading-ui");
  });

  it("returns ready state and invokes ready() handler in .match()", async () => {
    const cache = createQueryCache();
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(TodoSchema),
      run: async () => [{ id: "1", title: "Ship query", done: true }],
    });

    await cache.fetchQuery(listTodos, {});
    const result = cache.query(listTodos, {});

    expect(result.status).toBe("ready");
    expect(result.error).toBeNull();
    expect(
      result.match({
        loading: () => "loading-ui",
        error: (err) => `error:${err.message}`,
        ready: (items) => `ready:${items[0]?.title}`,
      }),
    ).toBe("ready:Ship query");
  });

  it("throws POLYPH510 when .match() is missing handlers", () => {
    const cache = createQueryCache();
    const d = deferred<Todo[]>();
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(TodoSchema),
      run: () => d.promise,
    });
    const result = cache.query(listTodos, {});

    expect(() =>
      // @ts-expect-error missing error and ready handlers
      result.match({ loading: () => "loading-ui" }),
    ).toThrow(/POLYPH510/);
  });

  it("transitions from error state back to ready when retry() is called", async () => {
    const cache = createQueryCache();
    let shouldFail = true;
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(TodoSchema),
      run: async () => {
        if (shouldFail) {
          throw new Error("Network down");
        }
        return [{ id: "1", title: "Recovered", done: false }];
      },
    });
    cache.query(listTodos, {});
    await flushPromises();
    const errRes = cache.query(listTodos, {});
    expect(errRes.status).toBe("error");
    expect(errRes.error?.message).toBe("Network down");

    shouldFail = false;
    errRes.retry();

    expect(cache.query(listTodos, {}).status).toBe("loading");

    await flushPromises();
    const recoveredRes = cache.query(listTodos, {});
    expect(recoveredRes.status).toBe("ready");
    expect(recoveredRes.data).toEqual([
      { id: "1", title: "Recovered", done: false },
    ]);
  });

  it("normalizes non-Error rejections into Error instances", async () => {
    const cache = createQueryCache();
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(TodoSchema),
      run: async () => Promise.reject("plain string failure"),
    });

    cache.query(listTodos, {});
    await flushPromises();
    const result = cache.query(listTodos, {});

    expect(result.status).toBe("error");
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error?.message).toBe("plain string failure");
  });

  it("deduplicates concurrent requests for the same endpoint and args", async () => {
    const cache = createQueryCache();
    const d = deferred<Todo[]>();
    const runSpy = vi.fn(() => d.promise);
    const listTodos = defineApi.read({
      args: t.object({ filter: t.default(t.string(), "all") }),
      returns: t.array(TodoSchema),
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

  it("fetches through top-level query() using the default query cache", async () => {
    const prevDefault = getDefaultQueryCache();
    const cache = createQueryCache();
    setDefaultQueryCache(cache);
    const getGreeting = defineApi.read({
      args: t.object({ name: t.string() }),
      returns: t.string(),
      run: async ({ name }) => `Hello, ${name}`,
    });

    try {
      const initial = query(getGreeting, { name: "Ada" });
      expect(initial.status).toBe("loading");

      await flushPromises();

      const ready = query(getGreeting, { name: "Ada" });
      expect(ready.status).toBe("ready");
      expect(ready.data).toBe("Hello, Ada");
    } finally {
      setDefaultQueryCache(prevDefault);
    }
  });

  it("accepts a custom queryClient and defaultOptions in createTanStackQueryCache", async () => {
    const customClient = new QueryClient();
    const cache = createTanStackQueryCache({
      queryClient: customClient,
      defaultOptions: { queries: { staleTime: 60_000 } },
    });
    const ping = defineApi.read({
      args: t.object({}),
      returns: t.string(),
      run: async () => "pong",
    });

    const data = await cache.fetchQuery(ping, {});

    expect(cache.client).toBe(customClient);
    expect(data).toBe("pong");
  });

  it("clears all cached entries on cache.clear()", async () => {
    const cache = createQueryCache();
    const getCount = defineApi.read({
      args: t.object({}),
      returns: t.int(),
      run: async () => 42,
    });
    await cache.fetchQuery(getCount, {});

    cache.clear();

    expect(cache.getQueryData(getCount, {})).toBeUndefined();
  });

  it("updates cached data directly and via updater function in setQueryData()", () => {
    const cache = createQueryCache();
    const getCount = defineApi.read({
      args: t.object({}),
      returns: t.int(),
      run: async () => 0,
    });

    cache.setQueryData(getCount, {}, 10);
    expect(cache.getQueryData(getCount, {})).toBe(10);

    cache.setQueryData(getCount, {}, (prev) => (prev ?? 0) + 5);
    expect(cache.getQueryData(getCount, {})).toBe(15);
  });

  it("notifies subscribers of error states", async () => {
    const cache = createQueryCache();
    const failing = defineApi.read({
      args: t.object({}),
      returns: t.string(),
      run: async () => {
        throw new Error("Subscribe failure");
      },
    });
    const snapshots: Array<QueryResult<string>> = [];

    const unsubscribe = cache.subscribe(failing, {}, (res) =>
      snapshots.push(res),
    );
    await flushPromises();
    unsubscribe();

    const last = snapshots.at(-1);
    expect(last?.status).toBe("error");
    expect(last?.error?.message).toBe("Subscribe failure");
  });

  it("stops notifying a listener after unsubscribe()", async () => {
    const cache = createQueryCache();
    let count = 1;
    const getCount = defineApi.read({
      args: t.object({}),
      returns: t.int(),
      run: async () => count,
    });
    const snapshots: Array<QueryResult<number>> = [];
    const unsubscribe = cache.subscribe(getCount, {}, (res) =>
      snapshots.push(res),
    );
    await flushPromises();
    const countBeforeUnsub = snapshots.length;

    unsubscribe();
    count = 2;
    await cache.invalidate(getCount);
    await flushPromises();

    expect(snapshots).toHaveLength(countBeforeUnsub);
  });

  it("refreshes all arg variants on endpoint-scoped invalidation", async () => {
    const cache = createQueryCache();
    let todosDb: Todo[] = [
      { id: "1", title: "First", done: false },
      { id: "2", title: "Second", done: false },
    ];
    const listTodos = defineApi.read({
      args: t.object({ filter: t.default(t.string(), "all") }),
      returns: t.array(TodoSchema),
      run: async ({ filter }) =>
        filter === "done" ? todosDb.filter((x) => x.done) : todosDb,
    });
    const markDone = defineApi.write({
      args: t.object({ id: t.string() }),
      returns: t.boolean(),
      invalidates: [listTodos],
      run: async ({ id }) => {
        todosDb = todosDb.map((item) =>
          item.id === id ? { ...item, done: true } : item,
        );
        return true;
      },
    });
    const allSnapshots: Array<QueryResult<Todo[]>> = [];
    const doneSnapshots: Array<QueryResult<Todo[]>> = [];
    const unsubAll = cache.subscribe(listTodos, {}, (r) =>
      allSnapshots.push(r),
    );
    const unsubDone = cache.subscribe(listTodos, { filter: "done" }, (r) =>
      doneSnapshots.push(r),
    );
    await flushPromises();

    await markDone.run({ id: "1" }, { cache });
    await flushPromises();

    expect(allSnapshots.at(-1)?.data?.[0]?.done).toBe(true);
    expect(doneSnapshots.at(-1)?.data).toEqual([
      { id: "1", title: "First", done: true },
    ]);

    unsubAll();
    unsubDone();
  });

  it("refreshes only matching args on arg-scoped invalidation with a function", async () => {
    const cache = createQueryCache();
    let version = 1;
    const getTodo = defineApi.read({
      args: t.object({ id: t.string() }),
      returns: TodoSchema,
      run: async ({ id }) => ({ id, title: `v${version}`, done: false }),
    });
    const bumpTodo = defineApi.write({
      args: t.object({ id: t.string() }),
      returns: t.boolean(),
      invalidates: [{ query: getTodo, args: ({ id }) => ({ id }) }],
      run: async () => {
        version = 2;
        return true;
      },
    });
    const todo1Snapshots: Array<QueryResult<Todo>> = [];
    const todo2Snapshots: Array<QueryResult<Todo>> = [];
    const unsub1 = cache.subscribe(getTodo, { id: "1" }, (r) =>
      todo1Snapshots.push(r),
    );
    const unsub2 = cache.subscribe(getTodo, { id: "2" }, (r) =>
      todo2Snapshots.push(r),
    );
    await flushPromises();

    await bumpTodo.run({ id: "1" }, { cache });
    await flushPromises();

    expect(todo1Snapshots.at(-1)?.data?.title).toBe("v2");
    expect(todo2Snapshots.at(-1)?.data?.title).toBe("v1");

    unsub1();
    unsub2();
  });

  it("refreshes matching args on arg-scoped invalidation with static args", async () => {
    const cache = createQueryCache();
    let version = 1;
    const getTodo = defineApi.read({
      args: t.object({ id: t.string() }),
      returns: TodoSchema,
      run: async ({ id }) => ({ id, title: `v${version}`, done: false }),
    });
    const bumpPinned = defineApi.write({
      args: t.object({}),
      returns: t.boolean(),
      invalidates: [{ query: getTodo, args: { id: "1" } }],
      run: async () => {
        version = 2;
        return true;
      },
    });
    const todo1Snapshots: Array<QueryResult<Todo>> = [];
    const todo2Snapshots: Array<QueryResult<Todo>> = [];
    const unsub1 = cache.subscribe(getTodo, { id: "1" }, (r) =>
      todo1Snapshots.push(r),
    );
    const unsub2 = cache.subscribe(getTodo, { id: "2" }, (r) =>
      todo2Snapshots.push(r),
    );
    await flushPromises();

    await bumpPinned.run({}, { cache });
    await flushPromises();

    expect(todo1Snapshots.at(-1)?.data?.title).toBe("v2");
    expect(todo2Snapshots.at(-1)?.data?.title).toBe("v1");

    unsub1();
    unsub2();
  });

  it("applies optimistic update immediately and keeps updated state on success", async () => {
    const cache = createQueryCache();
    let todosDb: Todo[] = [
      { id: "1", title: "Keep me", done: false },
      { id: "2", title: "Delete me", done: false },
    ];
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(TodoSchema),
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
      run: ({ id }) => {
        todosDb = todosDb.filter((item) => item.id !== id);
        return d.promise;
      },
    });
    await cache.fetchQuery(listTodos, {});

    const writePromise = deleteTodo.run({ id: "2" }, { cache });
    await flushPromises();

    expect(cache.getQueryData(listTodos, {})).toEqual([
      { id: "1", title: "Keep me", done: false },
    ]);

    d.resolve({ deletedId: "2" });
    await writePromise;
    await flushPromises();

    expect(cache.getQueryData(listTodos, {})).toEqual([
      { id: "1", title: "Keep me", done: false },
    ]);
  });

  it("rolls back optimistic update when the write fails", async () => {
    const cache = createQueryCache();
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(TodoSchema),
      run: async () => [
        { id: "1", title: "Keep me", done: false },
        { id: "2", title: "Delete me", done: false },
      ],
    });
    const d = deferred<{ deletedId: string }>();
    const deleteTodo = defineApi.write({
      args: t.object({ id: t.string() }),
      returns: t.object({ deletedId: t.string() }),
      optimistic: {
        query: listTodos,
        args: () => ({}),
        apply: (items, { id }) => items.filter((item) => item.id !== id),
      },
      run: () => d.promise,
    });
    await cache.fetchQuery(listTodos, {});

    const writePromise = deleteTodo.run({ id: "2" }, { cache });
    await flushPromises();
    expect(cache.getQueryData(listTodos, {})).toHaveLength(1);

    d.reject(new Error("Delete failed"));
    await expect(writePromise).rejects.toThrow("Delete failed");

    expect(cache.getQueryData(listTodos, {})).toEqual([
      { id: "1", title: "Keep me", done: false },
      { id: "2", title: "Delete me", done: false },
    ]);
  });

  it("supports static args in optimistic config", async () => {
    const cache = createQueryCache();
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(TodoSchema),
      run: async () => [{ id: "1", title: "One", done: false }],
    });
    const d = deferred<boolean>();
    const completeFirst = defineApi.write({
      args: t.object({}),
      returns: t.boolean(),
      optimistic: {
        query: listTodos,
        args: {},
        apply: (items) => items.map((item) => ({ ...item, done: true })),
      },
      run: () => d.promise,
    });
    await cache.fetchQuery(listTodos, {});

    const writePromise = completeFirst.run({}, { cache });
    await flushPromises();

    expect(cache.getQueryData(listTodos, {})?.[0]?.done).toBe(true);

    d.resolve(true);
    await writePromise;
  });

  it("skips optimistic update when target query is not in cache", async () => {
    const cache = createQueryCache();
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(TodoSchema),
      run: async () => [],
    });
    const applySpy = vi.fn((items: Todo[]) => items);
    const deleteTodo = defineApi.write({
      args: t.object({ id: t.string() }),
      returns: t.boolean(),
      optimistic: {
        query: listTodos,
        args: {},
        apply: applySpy,
      },
      run: async () => {
        throw new Error("Server error");
      },
    });

    await expect(deleteTodo.run({ id: "1" }, { cache })).rejects.toThrow(
      "Server error",
    );

    expect(applySpy).not.toHaveBeenCalled();
    expect(cache.getQueryData(listTodos, {})).toBeUndefined();
  });

  it("integrates optimistic rollback with machine invoke onError", async () => {
    const prevDefault = getDefaultQueryCache();
    const cache = createQueryCache();
    setDefaultQueryCache(cache);

    try {
      const listTodos = defineApi.read({
        args: t.object({}),
        returns: t.array(TodoSchema),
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
            on: { remove: { to: "deleting" } },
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

  it("throws SchemaError when cache.query receives invalid Standard Schema args", async () => {
    const cache = createQueryCache();
    const getGreeting = defineApi.read({
      args: makeNonEmptyStringSchema(),
      returns: t.object({ message: t.string() }),
      run: async (name) => ({ message: `Hello, ${name}` }),
    });

    expect(() => cache.query(getGreeting, "")).toThrow(SchemaError);

    const data = await cache.fetchQuery(getGreeting, "Ada");
    expect(data).toEqual({ message: "Hello, Ada" });
  });

  it("validates async args schemas in read.run()", async () => {
    const asyncNonEmptyString: StandardSchemaV1<string, string> = {
      "~standard": {
        version: 1,
        vendor: "custom-async-test",
        async validate(value) {
          if (typeof value === "string" && value.length > 0) {
            return { value: value.trim() };
          }
          return { issues: [{ message: "Non-empty string required" }] };
        },
      },
    };
    const getGreeting = defineApi.read({
      args: asyncNonEmptyString,
      returns: t.string(),
      run: async (name) => `Hello, ${name}`,
    });

    await expect(getGreeting.run("  Ada  ")).resolves.toBe("Hello, Ada");
    await expect(getGreeting.run("")).rejects.toThrow(SchemaError);
  });

  it("throws SchemaError when read.run() returns data violating returns schema", async () => {
    const badRead = defineApi.read({
      args: t.object({}),
      returns: t.object({ count: t.int() }),
      run: async () => ({ count: "not-an-int" as unknown as number }),
    });

    await expect(badRead.run({})).rejects.toThrow(SchemaError);
  });

  it("throws SchemaError when write.run() receives invalid args", async () => {
    const runSpy = vi.fn(async () => "ok");
    const createItem = defineApi.write({
      args: makeNonEmptyStringSchema(),
      returns: t.string(),
      run: runSpy,
    });

    await expect(createItem.run("")).rejects.toThrow(SchemaError);
    expect(runSpy).not.toHaveBeenCalled();
  });

  it("throws SchemaError and rolls back optimistic update when write.run() returns invalid data", async () => {
    const cache = createQueryCache();
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(TodoSchema),
      run: async () => [{ id: "1", title: "Original", done: false }],
    });
    const badWrite = defineApi.write({
      args: t.object({}),
      returns: t.object({ ok: t.boolean() }),
      optimistic: {
        query: listTodos,
        args: {},
        apply: (items) => items.map((item) => ({ ...item, done: true })),
      },
      run: async () => ({ ok: "nope" as unknown as boolean }),
    });
    await cache.fetchQuery(listTodos, {});

    await expect(badWrite.run({}, { cache })).rejects.toThrow(SchemaError);

    expect(cache.getQueryData(listTodos, {})).toEqual([
      { id: "1", title: "Original", done: false },
    ]);
  });

  function makeCreateTodo() {
    return defineApi.write({
      args: t.object({ title: t.string() }),
      returns: TodoSchema,
      run: async ({ title }) => ({ id: "1", title, done: false }),
    });
  }

  function makeNonEmptyStringSchema(): StandardSchemaV1<string, string> {
    return {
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
  }
});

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
