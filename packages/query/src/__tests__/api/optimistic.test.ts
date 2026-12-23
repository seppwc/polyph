import { describe, expect, it, vi } from "vitest";
import { machine } from "@polyph/machine";
import { SchemaError, t } from "@polyph/schema";
import {
  createQueryCache,
  defineApi,
  getDefaultQueryCache,
  setDefaultQueryCache,
} from "../../index";
import { deferred, flushPromises, TodoSchema, type Todo } from "../test-helpers";

describe("optimistic updates", () => {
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
    const unsub = cache.subscribe(listTodos, {}, () => {});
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
    unsub();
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
});
