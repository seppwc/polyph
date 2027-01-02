import { t } from "@polyph/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as QueryModule from "../../index";

describe("default query cache", () => {
  let queryModule: typeof QueryModule;

  beforeEach(async () => {
    vi.resetModules();
    queryModule = await import("../../index");
  });

  it("is created with the first endpoint", () => {
    const { findDefaultQueryCache, getDefaultQueryCache, query } = queryModule;
    const before = findDefaultQueryCache();

    query.read({ returns: t.string(), run: () => "Ann" });

    expect(before).toBeUndefined();
    expect(findDefaultQueryCache()).toBe(getDefaultQueryCache());
  });

  it("is not replaced when endpoints are declared after setDefaultQueryCache", () => {
    const { createQueryCache, getDefaultQueryCache, query, setDefaultQueryCache } = queryModule;
    const cache = createQueryCache();
    setDefaultQueryCache(cache);

    query.read({ returns: t.string(), run: () => "Ann" });

    expect(getDefaultQueryCache()).toBe(cache);
  });
});
