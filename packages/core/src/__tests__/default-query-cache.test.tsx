import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as CoreModule from "../index";

describe("apps mounted before their first endpoint", () => {
  let core: typeof CoreModule;

  beforeEach(async () => {
    vi.resetModules();
    core = await import("../index");
  });

  it("mounts and takes a snapshot without a query cache", () => {
    const app = core.mount(() => <p>Hello</p>);

    expect(app.container.textContent).toBe("Hello");
    expect(app.snapshot().query).toEqual({});
    app.unmount();
  });

  it("logs queries of endpoints declared after mount", async () => {
    const app = core.mount(() => <p>Hello</p>);

    const readName = core.query.read({
      returns: core.t.string(),
      run: () => "Ann",
    });
    await core.getDefaultQueryCache().fetchQuery(readName);

    const types = app.log().map((event) => event.type);
    expect(types.filter((type) => type.startsWith("query:"))).toEqual([
      "query:fetch",
      "query:ready",
    ]);
    app.unmount();
  });
});
