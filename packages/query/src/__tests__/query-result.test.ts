import { describe, expect, it } from "vitest";
import { t } from "@polyph/schema";
import { createQueryCache, query } from "../index";
import { deferred, flushPromises, TodoSchema, type Todo } from "./test-helpers";

describe("QueryResult", () => {
  it("returns loading state and invokes loading() handler in .match()", () => {
    const cache = createQueryCache();
    const d = deferred<Todo[]>();
    const listTodos = query.read({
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
    const listTodos = query.read({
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
    const listTodos = query.read({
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
    const listTodos = query.read({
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
    const listTodos = query.read({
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

  it("refetches ready queries when refetch() is called", async () => {
    const cache = createQueryCache();
    let version = 1;
    const getCount = query.read({
      returns: t.object({ version: t.int() }),
      run: async () => ({ version }),
    });

    cache.query(getCount);
    await flushPromises();
    const readyRes = cache.query(getCount);
    expect(readyRes.status).toBe("ready");
    expect(readyRes.data).toEqual({ version: 1 });

    version = 2;
    readyRes.refetch();
    await flushPromises();
    const refreshed = cache.query(getCount);
    expect(refreshed.status).toBe("ready");
    expect(refreshed.data).toEqual({ version: 2 });
  });
});
