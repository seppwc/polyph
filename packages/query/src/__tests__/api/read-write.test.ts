import { describe, expect, it, vi } from "vitest";
import { SchemaError, t, type StandardSchemaV1 } from "@polyph/schema";
import { createQueryCache, query, type QueryResult } from "../../index";
import {
  flushPromises,
  makeNonEmptyStringSchema,
  TodoSchema,
  type Todo,
} from "../test-helpers";

describe("query read & write", () => {
  it("refreshes all arg variants on endpoint-scoped invalidation", async () => {
    const cache = createQueryCache();
    let todosDb: Todo[] = [
      { id: "1", title: "First", done: false },
      { id: "2", title: "Second", done: false },
    ];
    const listTodos = query.read({
      args: t.object({ filter: t.default(t.string(), "all") }),
      returns: t.array(TodoSchema),
      run: async ({ filter }) =>
        filter === "done" ? todosDb.filter((x) => x.done) : todosDb,
    });
    const markDone = query.write({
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
    const getTodo = query.read({
      args: t.object({ id: t.string() }),
      returns: TodoSchema,
      run: async ({ id }) => ({ id, title: `v${version}`, done: false }),
    });
    const bumpTodo = query.write({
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
    const getTodo = query.read({
      args: t.object({ id: t.string() }),
      returns: TodoSchema,
      run: async ({ id }) => ({ id, title: `v${version}`, done: false }),
    });
    const bumpPinned = query.write({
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

  it("throws SchemaError when cache.query receives invalid Standard Schema args", async () => {
    const cache = createQueryCache();
    const getGreeting = query.read({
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
    const getGreeting = query.read({
      args: asyncNonEmptyString,
      returns: t.string(),
      run: async (name) => `Hello, ${name}`,
    });

    await expect(getGreeting.run("  Ada  ")).resolves.toBe("Hello, Ada");
    await expect(getGreeting.run("")).rejects.toThrow(SchemaError);
  });

  it("throws SchemaError when read.run() returns data violating returns schema", async () => {
    const badRead = query.read({
      args: t.object({}),
      returns: t.object({ count: t.int() }),
      run: async () => ({ count: "not-an-int" as unknown as number }),
    });

    await expect(badRead.run({})).rejects.toThrow(SchemaError);
  });

  it("throws SchemaError when write.run() receives invalid args", async () => {
    const runSpy = vi.fn(async () => "ok");
    const createItem = query.write({
      args: makeNonEmptyStringSchema(),
      returns: t.string(),
      run: runSpy,
    });

    await expect(createItem.run("")).rejects.toThrow(SchemaError);
    expect(runSpy).not.toHaveBeenCalled();
  });

  it("supports omitting args on query.read and query.write", async () => {
    const cache = createQueryCache();
    let count = 0;
    const getCount = query.read({
      returns: t.object({ count: t.int() }),
      run: async () => ({ count }),
    });
    const increment = query.write({
      returns: t.object({ count: t.int() }),
      invalidates: [getCount],
      run: async () => {
        count += 1;
        return { count };
      },
    });

    expect(await cache.fetchQuery(getCount)).toEqual({ count: 0 });
    expect(await increment.run(undefined, { cache })).toEqual({ count: 1 });
    expect(await cache.fetchQuery(getCount)).toEqual({ count: 1 });
  });

  it("creates bound read and write endpoints via .from()", () => {
    const getTodo = query.read({
      args: t.object({ id: t.string() }),
      returns: TodoSchema,
      run: async ({ id }) => ({ id, title: "Task", done: false }),
    });
    const renameTodo = query.write({
      args: t.object({ id: t.string(), title: t.string() }),
      returns: TodoSchema,
      run: async ({ id, title }) => ({ id, title, done: false }),
    });

    const boundRead = getTodo.from(({ props }) => ({ id: props.id }));
    const boundWrite = renameTodo.from(({ props, event }) => ({
      id: props.id,
      title: event.title,
    }));

    expect(boundRead.kind).toBe("bound-read");
    expect(boundRead.endpoint).toBe(getTodo);
    expect(
      boundRead.select({ props: { id: "42" }, ctx: {}, event: undefined }),
    ).toEqual({ id: "42" });

    expect(boundWrite.kind).toBe("bound-write");
    expect(boundWrite.endpoint).toBe(renameTodo);
    expect(
      boundWrite.select({
        props: { id: "42" },
        ctx: {},
        event: { title: "Updated" },
      }),
    ).toEqual({ id: "42", title: "Updated" });
  });

  it("parses args once when a transforming schema goes through the cache", async () => {
    const cache = createQueryCache();
    const numberFromString: StandardSchemaV1<string, number> = {
      "~standard": {
        version: 1,
        vendor: "custom-test",
        validate: (value) =>
          typeof value === "string"
            ? { value: Number(value) }
            : { issues: [{ message: "Expected string" }] },
      },
    };
    const double = query.read({
      args: numberFromString,
      returns: t.number(),
      run: (value) => value * 2,
    });

    await expect(cache.fetchQuery(double, "21")).resolves.toBe(42);
  });

  it("uses the configured id for cache keys", () => {
    const cache = createQueryCache();
    const listTodos = query.read({
      id: "todos.list",
      returns: t.array(TodoSchema),
      run: async () => [],
    });

    expect(cache.getCacheKey(listTodos)).toBe('["todos.list"]');
  });
});
