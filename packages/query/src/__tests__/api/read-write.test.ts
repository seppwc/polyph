import { describe, expect, it, vi } from "vitest";
import { SchemaError, t, type StandardSchemaV1 } from "@polyph/schema";
import { createQueryCache, defineApi, type QueryResult } from "../../index";
import {
  flushPromises,
  makeNonEmptyStringSchema,
  TodoSchema,
  type Todo,
} from "../test-helpers";

describe("defineApi read & write", () => {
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
});
