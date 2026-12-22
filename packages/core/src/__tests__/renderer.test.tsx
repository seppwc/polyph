import { afterEach, describe, expect, it, vi } from "vitest";
import { createResource, createSignal } from "solid-js";
import {
  Boundary,
  Each,
  component,
  createQueryCache,
  defineApi,
  getDefaultQueryCache,
  mount,
  query,
  setDefaultQueryCache,
  t,
  type MountedApp,
  type QueryCachePort,
} from "../index";

describe("Polyph fine-grained DOM renderer (Issue #10)", () => {
  const mountedApps: MountedApp[] = [];
  let savedQueryCache: QueryCachePort | undefined;

  afterEach(() => {
    while (mountedApps.length > 0) {
      mountedApps.pop()!.unmount();
    }
    if (savedQueryCache !== undefined) {
      setDefaultQueryCache(savedQueryCache);
      savedQueryCache = undefined;
    }
    document.body.innerHTML = "";
  });

  it("executes view once per component instance and updates bound DOM nodes in-place", async () => {
    let viewCalls = 0;
    const Counter = component("Counter", {
      initial: "ready",
      ctx: { count: 5, label: "Clicks" },
      states: {
        ready: {
          on: { inc: { assign: (ctx) => ({ count: ctx.count + 1 }) } },
        },
      },
      view: ({ ctx, on }) => {
        viewCalls += 1;
        return (
          <div>
            <strong data-testid="label">{ctx.label}</strong>
            <span data-testid="count">{ctx.count}</span>
            <button data-testid="inc" onClick={on("inc")}>
              Add
            </button>
          </div>
        );
      },
    });
    const app = trackApp(mount(() => <Counter />, { verify: true }));
    const spanBefore = app.container.querySelector('[data-testid="count"]')!;
    const labelBefore = app.container.querySelector('[data-testid="label"]')!;

    button(app, "inc").click();
    await app.flush();

    expect(viewCalls).toBe(1);
    expect(app.container.querySelector('[data-testid="count"]')).toBe(spanBefore);
    expect(app.container.querySelector('[data-testid="label"]')).toBe(labelBefore);
    expect(spanBefore.textContent).toBe("6");
  });

  it("initializes omitted props using t.default", () => {
    const Greeter = component("Greeter", {
      props: { count: t.default(t.int(), 42) },
      view: ({ props }) => <span data-testid="val">{props.count}</span>,
    });

    const app = trackApp(mount(() => <Greeter />, { verify: true }));

    expect(textOf(app, "val")).toBe("42");
  });

  it("invokes event prop callback and records emitted event in snapshot()", () => {
    const onChanged = vi.fn();
    const Emitter = component("Emitter", {
      props: { onChanged: t.event(t.int()) },
      initial: "ready",
      ctx: { count: 7 },
      states: { ready: {} },
      view: ({ ctx, emit }) => (
        <button data-testid="notify" onClick={() => emit("onChanged", ctx.count)}>
          Notify
        </button>
      ),
    });
    const app = trackApp(mount(() => <Emitter onChanged={onChanged} />, { verify: true }));

    button(app, "notify").click();

    expect(onChanged).toHaveBeenCalledWith(7);
    expect(app.snapshot().components[0]?.emitted).toHaveLength(1);
    expect(app.snapshot().components[0]?.emitted[0]).toMatchObject({
      event: "onChanged",
      payload: 7,
    });
  });

  it("throws when component receives invalid schema prop or non-function event prop", () => {
    const Strict = component("Strict", {
      props: {
        count: t.int(),
        onDone: t.event(t.string()),
      },
      view: () => <div />,
    });

    // @ts-expect-error testing invalid runtime prop type
    expect(() => mount(() => <Strict count="bad" />)).toThrow();
    // @ts-expect-error testing invalid event prop type
    expect(() => mount(() => <Strict count={1} onDone="not-fn" />)).toThrow(
      /Invalid event prop "onDone"/,
    );
  });

  it("batches multiple synchronous updates into a single microtask flush", async () => {
    const BatchCounter = component("BatchCounter", {
      initial: "idle",
      ctx: { count: 0 },
      states: {
        idle: {
          on: { inc: { assign: (ctx) => ({ count: ctx.count + 1 }) } },
        },
      },
      view: ({ ctx, send }) => (
        <div>
          <span data-testid="val">{ctx.count}</span>
          <button
            data-testid="multi"
            onClick={() => {
              send("inc");
              send("inc");
              send("inc");
            }}
          >
            +3
          </button>
        </div>
      ),
    });
    const app = trackApp(mount(() => <BatchCounter />, { verify: true }));

    button(app, "multi").click();

    expect(textOf(app, "val")).toBe("0");

    await app.flush();

    expect(textOf(app, "val")).toBe("3");
  });

  it("updates can() reactively on disabled props when guard and state change", async () => {
    const Guarded = component("Guarded", {
      initial: "editing",
      ctx: { text: "" },
      states: {
        editing: {
          on: {
            type: { assign: (_, env) => ({ text: String(env.event) }) },
            submit: { to: "done", guard: (ctx) => ctx.text.length > 0 },
          },
        },
        done: {},
      },
      view: (v) => (
        <div>
          <button data-testid="fill" onClick={() => v.send("type", "hello")}>
            Fill
          </button>
          <button data-testid="submit" disabled={!v.can("submit")} onClick={v.on("submit")}>
            {v.state === "done" ? "Done" : "Submit"}
          </button>
        </div>
      ),
    });
    const app = trackApp(mount(() => <Guarded />, { verify: true }));
    const submitBtn = button(app, "submit");

    expect(submitBtn.disabled).toBe(true);

    button(app, "fill").click();
    await app.flush();
    expect(submitBtn.disabled).toBe(false);

    submitBtn.click();
    await app.flush();
    expect(submitBtn.disabled).toBe(true);
    expect(submitBtn.textContent).toBe("Done");
  });

  it("reconciles keyed <Each> lists in-place when updating, reordering, and adding", async () => {
    interface Item {
      id: string;
      title: string;
    }
    const ListApp = component("ListApp", {
      initial: "ready",
      ctx: {
        items: [
          { id: "a", title: "Alpha" },
          { id: "b", title: "Beta" },
        ] as Item[],
      },
      states: {
        ready: {
          on: { setItems: { assign: (_, env) => ({ items: env.event as Item[] }) } },
        },
      },
      view: ({ ctx, send }) => (
        <div>
          <ul>
            <Each items={ctx.items} key={(item) => item.id}>
              {(item) => <li data-id={item.id}>{item.title}</li>}
            </Each>
          </ul>
          <button
            data-testid="reorder"
            onClick={() =>
              send("setItems", [
                { id: "b", title: "Beta Updated" },
                { id: "c", title: "Gamma" },
                { id: "a", title: "Alpha" },
              ])
            }
          >
            Update
          </button>
        </div>
      ),
    });
    const app = trackApp(mount(() => <ListApp />, { verify: true }));
    const liA1 = app.container.querySelector('li[data-id="a"]')!;
    const liB1 = app.container.querySelector('li[data-id="b"]')!;

    button(app, "reorder").click();
    await app.flush();

    const lis = Array.from(app.container.querySelectorAll("li"));
    expect(lis.map((el) => el.getAttribute("data-id"))).toEqual(["b", "c", "a"]);
    expect(lis[0]).toBe(liB1);
    expect(lis[0]!.textContent).toBe("Beta Updated");
    expect(lis[1]!.textContent).toBe("Gamma");
    expect(lis[2]).toBe(liA1);
  });

  it("removes stale <Each> items from the DOM when omitted from items", async () => {
    interface Item {
      id: string;
      title: string;
    }
    const RemovableList = component("RemovableList", {
      initial: "ready",
      ctx: {
        items: [
          { id: "a", title: "Alpha" },
          { id: "b", title: "Beta" },
          { id: "c", title: "Gamma" },
        ] as Item[],
      },
      states: {
        ready: {
          on: { setItems: { assign: (_, env) => ({ items: env.event as Item[] }) } },
        },
      },
      view: ({ ctx, send }) => (
        <div>
          <ul>
            <Each items={ctx.items} key={(item) => item.id}>
              {(item) => <li data-id={item.id}>{item.title}</li>}
            </Each>
          </ul>
          <button
            data-testid="remove"
            onClick={() =>
              send("setItems", [
                { id: "a", title: "Alpha" },
                { id: "c", title: "Gamma" },
              ])
            }
          >
            Remove
          </button>
        </div>
      ),
    });
    const app = trackApp(mount(() => <RemovableList />, { verify: true }));
    const liB = app.container.querySelector('li[data-id="b"]')!;

    button(app, "remove").click();
    await app.flush();

    const ids = Array.from(app.container.querySelectorAll("li")).map((el) =>
      el.getAttribute("data-id"),
    );
    expect(ids).toEqual(["a", "c"]);
    expect(app.container.contains(liB)).toBe(false);
  });

  it("renders primitive items and transitions to and from an empty <Each> list", async () => {
    const TagList = component("TagList", {
      initial: "ready",
      ctx: { tags: ["one", "two"] as string[] },
      states: {
        ready: {
          on: { setTags: { assign: (_, env) => ({ tags: env.event as string[] }) } },
        },
      },
      view: ({ ctx, send }) => (
        <div>
          <ul>
            <Each items={ctx.tags} key={(tag) => tag}>
              {(tag) => <li>{tag}</li>}
            </Each>
          </ul>
          <button data-testid="clear" onClick={() => send("setTags", [])}>
            Clear
          </button>
          <button data-testid="restore" onClick={() => send("setTags", ["three"])}>
            Restore
          </button>
        </div>
      ),
    });
    const app = trackApp(mount(() => <TagList />, { verify: true }));

    expect(Array.from(app.container.querySelectorAll("li")).map((el) => el.textContent)).toEqual([
      "one",
      "two",
    ]);

    button(app, "clear").click();
    await app.flush();
    expect(app.container.querySelectorAll("li")).toHaveLength(0);

    button(app, "restore").click();
    await app.flush();
    expect(Array.from(app.container.querySelectorAll("li")).map((el) => el.textContent)).toEqual([
      "three",
    ]);
  });

  it("throws POLYPH610 if <Each> is missing key prop", () => {
    const BadList = component("BadList", {
      view: () => (
        <ul>
          {/* @ts-expect-error testing missing key at runtime */}
          <Each items={[{ id: "1" }]}>{(item) => <li>{item.id}</li>}</Each>
        </ul>
      ),
    });

    expect(() => mount(() => <BadList />)).toThrow(/POLYPH610/);
  });

  it("throws POLYPH610 if <Each> has duplicate keys", () => {
    const DupList = component("DupList", {
      view: () => (
        <ul>
          <Each items={[{ id: "dup" }, { id: "dup" }]} key={(item) => item.id}>
            {(item) => <li>{item.id}</li>}
          </Each>
        </ul>
      ),
    });

    expect(() => mount(() => <DupList />)).toThrow(/POLYPH610.*Duplicate key "dup"/);
  });

  it("catches thrown render errors in <Boundary> and recovers on reset", async () => {
    const [shouldThrow, setShouldThrow] = createSignal(true);
    const Buggy = component("Buggy", {
      view: () => {
        if (shouldThrow()) {
          throw new Error("Boom in view");
        }
        return <p data-testid="ok">Recovered</p>;
      },
    });
    const app = trackApp(
      mount(
        () => (
          <Boundary
            fallback={(err, reset) => (
              <div>
                <span data-testid="err">{err.message}</span>
                <button
                  data-testid="reset"
                  onClick={() => {
                    setShouldThrow(false);
                    reset();
                  }}
                >
                  Retry
                </button>
              </div>
            )}
          >
            <Buggy />
          </Boundary>
        ),
        { verify: true },
      ),
    );

    expect(textOf(app, "err")).toBe("Boom in view");

    button(app, "reset").click();
    await app.flush();

    expect(textOf(app, "ok")).toBe("Recovered");
  });

  it("renders static JSX fallback when <Boundary> catches an error", () => {
    const Broken = component("Broken", {
      view: () => {
        throw new Error("Crash");
      },
    });

    const app = trackApp(
      mount(
        () => (
          <Boundary fallback={<span data-testid="static-err">Something failed</span>}>
            <Broken />
          </Boundary>
        ),
        { verify: true },
      ),
    );

    expect(textOf(app, "static-err")).toBe("Something failed");
  });

  it("renders loading fallback via <Boundary loading={...}> while a resource suspends", async () => {
    const deferred = createDeferred<string>();
    const AsyncPanel = component("AsyncPanel", {
      view: () => {
        const [data] = createResource(() => deferred.promise);
        return <span data-testid="loaded">{data()}</span>;
      },
    });
    const app = trackApp(
      mount(
        () => (
          <Boundary
            fallback={<span data-testid="err">Error</span>}
            loading={<span data-testid="loading">Loading...</span>}
          >
            <AsyncPanel />
          </Boundary>
        ),
        { verify: true },
      ),
    );

    expect(textOf(app, "loading")).toBe("Loading...");

    deferred.resolve("Ready!");
    await Promise.resolve();
    await app.flush();

    expect(textOf(app, "loaded")).toBe("Ready!");
  });

  it("renders query(...).match(...) reactively without re-running view", async () => {
    savedQueryCache = getDefaultQueryCache();
    setDefaultQueryCache(createQueryCache());
    const deferred = createDeferred<Array<{ id: string; title: string }>>();
    let viewCalls = 0;
    const Todo = t.object({ id: t.string(), title: t.string() });
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(Todo),
      run: () => deferred.promise,
    });
    const TodoList = component("TodoList", {
      view: () => {
        viewCalls += 1;
        const todos = query(listTodos, {});
        return todos.match({
          loading: () => <p data-testid="loading">Loading...</p>,
          error: (err, retry) => (
            <button data-testid="err" onClick={retry}>
              {err.message}
            </button>
          ),
          ready: (items) => (
            <ul>
              <Each items={items} key={(item) => item.id}>
                {(item) => <li>{item.title}</li>}
              </Each>
            </ul>
          ),
        });
      },
    });
    const app = trackApp(mount(() => <TodoList />, { verify: true }));

    expect(viewCalls).toBe(1);
    expect(textOf(app, "loading")).toBe("Loading...");

    deferred.resolve([{ id: "1", title: "Ship Issue #10" }]);
    await flushMicrotasks();
    await app.flush();

    expect(viewCalls).toBe(1);
    expect(app.container.querySelector("li")?.textContent).toBe("Ship Issue #10");
  });

  it("detects detached <Each> DOM nodes in dev-mode verify pass", () => {
    const List = component("List", {
      view: () => (
        <ul>
          <Each items={[{ id: "1", name: "One" }]} key={(x) => x.id}>
            {(x) => <li>{x.name}</li>}
          </Each>
        </ul>
      ),
    });
    const app = trackApp(mount(() => <List />, { verify: true }));
    const li = app.container.querySelector("li")!;

    li.parentNode!.removeChild(li);

    expect(() => app.verify()).toThrow(/POLYPH_VERIFY/);
  });

  it("replays recorded transition events via app.replay()", async () => {
    const Stepper = component("Stepper", {
      initial: "idle",
      ctx: { count: 0 },
      states: {
        idle: {
          on: { inc: { assign: (ctx) => ({ count: ctx.count + 1 }) } },
        },
      },
      view: ({ ctx }) => <span data-testid="count">{ctx.count}</span>,
    });
    const app = trackApp(mount(() => <Stepper />, { verify: true }));

    app.replay([
      { type: "init", state: "idle", ctx: { count: 0 }, timestamp: 1 },
      { type: "transition", from: "idle", to: "idle", event: "inc", ctx: { count: 1 }, timestamp: 2 },
      { type: "transition", from: "idle", to: "idle", event: "inc", ctx: { count: 2 }, timestamp: 3 },
    ]);
    await app.flush();

    expect(textOf(app, "count")).toBe("2");
  });

  function trackApp(app: MountedApp): MountedApp {
    mountedApps.push(app);
    return app;
  }

  function button(app: MountedApp, testId: string): HTMLButtonElement {
    return app.container.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement;
  }

  function textOf(app: MountedApp, testId: string): string | null | undefined {
    return app.container.querySelector(`[data-testid="${testId}"]`)?.textContent;
  }

  function createDeferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  async function flushMicrotasks(ticks = 5): Promise<void> {
    for (let i = 0; i < ticks; i += 1) {
      await Promise.resolve();
    }
  }
});
