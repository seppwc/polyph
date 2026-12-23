import { QueryClient } from "@tanstack/query-core";
import { describe, expect, it, vi } from "vitest";
import { t } from "@polyph/schema";
import {
  createQueryCache,
  createTanStackQueryCache,
  defineApi,
  getDefaultQueryCache,
  query,
  setDefaultQueryCache,
  type QueryResult,
} from "../../index";
import {
  deferred,
  flushPromises,
  makeCreateTodo,
  TodoSchema,
  type Todo,
} from "../test-helpers";

describe("TanStackQueryCache", () => {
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

  it("removes inactive queries on invalidate by default (remove-inactive)", async () => {
    const cache = createQueryCache();
    let version = 1;
    let fetches = 0;
    const listItems = defineApi.read({
      args: t.object({ filter: t.string() }),
      returns: t.int(),
      run: async () => {
        fetches += 1;
        return version;
      },
    });
    const unsubDaily = cache.subscribe(listItems, { filter: "daily" }, () => {});
    await flushPromises();
    unsubDaily();
    const fetchesBeforeInvalidate = fetches;

    version = 2;
    await cache.invalidate(listItems);

    expect(fetches).toBe(fetchesBeforeInvalidate);
    expect(cache.getQueryData(listItems, { filter: "daily" })).toBeUndefined();
  });

  it("refetches inactive queries on invalidate when invalidationPolicy is refetch-all", async () => {
    const cache = createQueryCache({ invalidationPolicy: "refetch-all" });
    let version = 1;
    const listItems = defineApi.read({
      args: t.object({ filter: t.string() }),
      returns: t.int(),
      run: async () => version,
    });
    const unsubDaily = cache.subscribe(listItems, { filter: "daily" }, () => {});
    await flushPromises();
    unsubDaily();

    version = 2;
    await cache.invalidate(listItems);
    await flushPromises();

    expect(cache.getQueryData(listItems, { filter: "daily" })).toBe(2);
  });

  it("keeps stale inactive data on invalidate when invalidationPolicy is stale-while-revalidate", async () => {
    const cache = createQueryCache({
      invalidationPolicy: "stale-while-revalidate",
    });
    let version = 1;
    const listItems = defineApi.read({
      args: t.object({ filter: t.string() }),
      returns: t.int(),
      run: async () => version,
    });
    const unsubDaily = cache.subscribe(listItems, { filter: "daily" }, () => {});
    await flushPromises();
    unsubDaily();

    version = 2;
    await cache.invalidate(listItems);

    expect(cache.getQueryData(listItems, { filter: "daily" })).toBe(1);
  });
});
