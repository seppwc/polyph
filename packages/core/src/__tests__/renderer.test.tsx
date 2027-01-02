import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemo, createResource, createSignal, untrack } from "solid-js";
import {
  Boundary,
  Each,
  component,
  createQueryCache,
  getDefaultQueryCache,
  mount,
  query,
  setDefaultQueryCache,
  store,
  t,
  type MountedApp,
  type QueryCachePort,
  type StandardSchemaV1,
} from "../index";
import { flushSync, scheduleUpdate } from "../runtime/mount/scheduler";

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
      events: { inc: null },
      states: {
        ready: {
          on: { inc: { assign: (ctx) => ({ count: ctx.count + 1 }) } },
        },
      },
      view: ({ ctx, send }) => {
        viewCalls += 1;
        return (
          <div>
            <strong data-testid="label">{ctx.label}</strong>
            <span data-testid="count">{ctx.count}</span>
            <button data-testid="inc" onClick={() => send("inc")}>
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

  it("emits a t.event() prop without a payload argument", () => {
    const onPress = vi.fn();
    const Press = component("Press", {
      props: { onPress: t.event() },
      view: ({ emit }) => (
        <button data-testid="press" onClick={() => emit("onPress")}>
          Press
        </button>
      ),
    });
    const app = trackApp(mount(() => <Press onPress={onPress} />, { verify: true }));

    button(app, "press").click();

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("requires the payload of an event declared with one", () => {
    const Rating = component("Rating", {
      props: { onRate: t.event(t.int()) },
      view: ({ emit }) => (
        // @ts-expect-error onRate needs an integer payload
        <button data-testid="rate" onClick={() => emit("onRate")}>
          Rate
        </button>
      ),
    });

    const app = trackApp(mount(() => <Rating />, { verify: true }));

    expect(textOf(app, "rate")).toBe("Rate");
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
      events: { inc: null },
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
      events: { type: t.string(), submit: null },
      states: {
        editing: {
          on: {
            type: { assign: (_, env) => ({ text: env.event }) },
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
          <button data-testid="submit" disabled={!v.can("submit")} onClick={() => v.send("submit")}>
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
      events: { setItems: t.array(t.object({ id: t.string(), title: t.string() })) },
      states: {
        ready: {
          on: { setItems: { assign: (_, env) => ({ items: env.event }) } },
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
      events: { setItems: t.array(t.object({ id: t.string(), title: t.string() })) },
      states: {
        ready: {
          on: { setItems: { assign: (_, env) => ({ items: env.event }) } },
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
      events: { setTags: t.array(t.string()) },
      states: {
        ready: {
          on: { setTags: { assign: (_, env) => ({ tags: env.event }) } },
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

  it("updates <Each> rows whose root element is conditional", async () => {
    const List = component("List", {
      initial: "ready",
      ctx: { items: [{ id: "1", done: false }] },
      events: { finish: null },
      states: {
        ready: {
          on: { finish: { assign: () => ({ items: [{ id: "1", done: true }] }) } },
        },
      },
      view: ({ ctx }) => (
        <div>
          <Each items={ctx.items} key={(item) => item.id}>
            {(item) => <>{item.done ? <b>done</b> : <i>open</i>}</>}
          </Each>
        </div>
      ),
    });
    const app = trackApp(mount(() => <List />, { verify: true }));

    app.send("finish");
    await app.flush();

    expect(app.container.innerHTML).toBe("<div><b>done</b></div>");
  });

  it("updates primitive <Each> items that keep their key", async () => {
    const List = component("List", {
      initial: "ready",
      ctx: { names: ["Ada", "Grace"] },
      events: { rename: null },
      states: {
        ready: {
          on: { rename: { assign: () => ({ names: ["Ada", "Edith"] }) } },
        },
      },
      view: ({ ctx }) => (
        <ul>
          <Each items={ctx.names} key={(_, index) => index}>
            {(name) => <li>{name}</li>}
          </Each>
        </ul>
      ),
    });
    const app = trackApp(mount(() => <List />, { verify: true }));

    app.send("rename");
    await app.flush();

    expect(app.container.innerHTML).toBe("<ul><li>Ada</li><li>Edith</li></ul>");
  });

  it("does not modify the source items when an <Each> row updates", async () => {
    const first = { id: "1", title: "first" };
    const second = { id: "1", title: "second" };
    const [items, setItems] = createSignal([first]);
    const app = trackApp(
      mount(() => (
        <Each items={items()} key={(item) => item.id}>
          {(item) => <p>{item.title}</p>}
        </Each>
      )),
    );

    setItems([second]);
    await app.flush();

    expect(app.container.textContent).toBe("second");
    expect(first.title).toBe("first");
  });

  it("applies the remaining updates in a batch when one throws", () => {
    const applied: string[] = [];
    scheduleUpdate(() => {
      throw new Error("update failed");
    });
    scheduleUpdate(() => void applied.push("second"));

    expect(() => flushSync()).toThrow("update failed");

    expect(applied).toEqual(["second"]);
  });

  it("parses a prop once per change rather than on every read", async () => {
    let parses = 0;
    const countingSchema: StandardSchemaV1<string, { text: string }> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (value) => {
          parses += 1;
          return { value: { text: String(value) } };
        },
      },
    };
    const [label, setLabel] = createSignal("one");
    const Label = component("Label", {
      props: { label: countingSchema },
      view: ({ props }) => (
        <p title={props.label.text} lang={props.label.text}>
          {props.label.text}
        </p>
      ),
    });
    const app = trackApp(mount(() => <Label label={label()} />));
    const parsesAfterMount = parses;

    setLabel("two");

    expect(app.container.textContent).toBe("two");
    expect(parses - parsesAfterMount).toBe(1);
  });

  it("keeps a shared query loading for others when an invoking state is left", async () => {
    const cache = createQueryCache();
    const response = createDeferred<string>();
    const getName = query.read({
      returns: t.string(),
      run: () => response.promise,
    });
    const Loader = component("Loader", {
      initial: "loading",
      ctx: {},
      events: { cancel: null },
      states: {
        loading: {
          on: { cancel: { to: "idle" } },
          invoke: { run: getName, onDone: { to: "idle" }, onError: { to: "idle" } },
        },
        idle: {},
      },
      view: () => null,
    });
    const Name = component("Name", {
      queries: { name: getName },
      view: ({ queries }) => (
        <p>
          {queries.name.match({
            loading: () => "loading",
            error: () => "error",
            ready: (name) => name,
          })}
        </p>
      ),
    });
    const app = trackApp(
      mount(() => [<Loader />, <Name />], { queryCache: cache }),
    );

    app.send("cancel");
    response.resolve("Ada");
    await flushMicrotasks(20);
    await app.flush();

    expect(app.container.textContent).toBe("Ada");
  });

  it("limits the DOM events kept for log() to maxTraceLength", async () => {
    const [count, setCount] = createSignal(0);
    const app = trackApp(
      mount(() => <p title={String(count())} />, { maxTraceLength: 2 }),
    );

    for (const next of [1, 2, 3]) setCount(next);
    await app.flush();

    const writes = app.log().filter((event) => event.type === "dom:write");
    expect(writes).toHaveLength(2);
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
    const listTodos = query.read({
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
      events: { inc: null },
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

  it("keeps ready child mounted when write() invalidates parent query mid-invoke", async () => {
    savedQueryCache = getDefaultQueryCache();
    setDefaultQueryCache(createQueryCache());
    let current = { id: "1", title: "Draft", done: false };
    const TodoSchema = t.object({
      id: t.string(),
      title: t.string(),
      done: t.boolean(),
    });
    const getTodo = query.read({
      args: t.object({ id: t.string() }),
      returns: TodoSchema,
      run: async () => ({ ...current }),
    });
    const updateTodo = query.write({
      args: t.object({ id: t.string(), title: t.string() }),
      returns: TodoSchema,
      invalidates: [{ query: getTodo, args: ({ id }) => ({ id }) }],
      run: async ({ title }) => {
        current = { ...current, title };
        return { ...current };
      },
    });
    let childMounts = 0;
    const EditChild = component("EditChild", {
      props: { todo: TodoSchema },
      initial: "editing",
      ctx: (props) => ({ title: props.todo.title }),
      events: { save: null },
      states: {
        editing: {
          on: { save: { to: "saving" } },
        },
        saving: {
          invoke: {
            run: (_, env) =>
              updateTodo.run({ id: env.props.todo.id, title: "Updated" }),
            onDone: {
              to: "saved",
              assign: (_, env) => ({
                title: (env.event as { title: string }).title,
              }),
            },
            onError: {
              to: "editing",
            },
          },
        },
        saved: {},
      },
      view: (v) => {
        childMounts += 1;
        return (
          <button
            data-testid="save"
            data-state={v.state}
            onClick={() => v.send("save")}
          >
            {v.state}
          </button>
        );
      },
    });
    const Parent = component("Parent", {
      view: () => {
        const todo = query(getTodo, { id: "1" });
        return todo.match({
          loading: () => <p>Loading</p>,
          error: (err) => <p>{err.message}</p>,
          ready: (item) => <EditChild todo={item} />,
        });
      },
    });
    const app = trackApp(mount(() => <Parent />, { verify: true }));
    await flushMicrotasks();
    await app.flush();

    button(app, "save").click();
    await flushMicrotasks(20);
    await app.flush();

    expect(childMounts).toBe(1);
    expect(textOf(app, "save")).toBe("saved");
  });

  it("binds component queries with .from() and renders queries.match in view", async () => {
    const deferred = createDeferred<{ id: string; title: string }>();
    const getItem = query.read({
      args: t.object({ id: t.string() }),
      returns: t.object({ id: t.string(), title: t.string() }),
      run: () => deferred.promise,
    });
    const ItemView = component("ItemView", {
      props: { id: t.string() },
      queries: {
        item: getItem.from(({ props }) => ({ id: props.id })),
      },
      view: ({ queries }) => (
        <div data-testid="item">
          {queries.item.match({
            loading: () => "loading",
            error: (err) => `error:${err.message}`,
            ready: (data) => `ready:${data.title}`,
          })}
        </div>
      ),
    });

    const app = trackApp(mount(() => <ItemView id="42" />));
    expect(textOf(app, "item")).toBe("loading");

    deferred.resolve({ id: "42", title: "Ship queries" });
    await flushMicrotasks(20);
    await app.flush();

    expect(textOf(app, "item")).toBe("ready:Ship queries");
  });

  it("skips a query when .from() returns null (status idle) and reruns when ctx changes", async () => {
    savedQueryCache = getDefaultQueryCache();
    setDefaultQueryCache(createQueryCache());
    let fetchCount = 0;
    const getItem = query.read({
      args: t.object({ id: t.string() }),
      returns: t.object({ id: t.string(), title: t.string() }),
      run: async ({ id }) => {
        fetchCount += 1;
        return { id, title: `Title ${id}` };
      },
    });
    const ItemView = component("ItemView", {
      queries: {
        item: getItem.from(({ ctx }) => (ctx.selectedId ? { id: ctx.selectedId } : null)),
      },
      events: { select: t.string(), clear: null },
      initial: "idle",
      ctx: { selectedId: null as string | null },
      states: {
        idle: {
          on: {
            select: {
              assign: (_, env) => ({ selectedId: env.event }),
            },
            clear: {
              assign: () => ({ selectedId: null }),
            },
          },
        },
      },
      view: ({ queries, send }) => (
        <div>
          <div data-testid="status">{queries.item.status}</div>
          <div data-testid="item">
            {queries.item.match({
              idle: () => "no-selection",
              loading: () => "loading",
              error: (err) => `error:${err.message}`,
              ready: (data) => `ready:${data.title}`,
            })}
          </div>
          <button data-testid="select" onClick={() => send("select", "7")}>
            Select
          </button>
          <button data-testid="refetch" onClick={() => queries.item.refetch()}>
            Refetch
          </button>
        </div>
      ),
    });

    const app = trackApp(mount(() => <ItemView />));
    expect(textOf(app, "status")).toBe("idle");
    expect(textOf(app, "item")).toBe("no-selection");
    expect(fetchCount).toBe(0);

    app.send("select", "7");
    await flushMicrotasks(20);
    await app.flush();

    expect(textOf(app, "status")).toBe("ready");
    expect(textOf(app, "item")).toBe("ready:Title 7");
    expect(fetchCount).toBe(1);

    (app.container.querySelector('[data-testid="refetch"]') as HTMLButtonElement).click();
    await flushMicrotasks(20);
    await app.flush();
    expect(fetchCount).toBe(2);
  });

  it("runs bound write endpoint in invoke.run with props and event", async () => {
    savedQueryCache = getDefaultQueryCache();
    setDefaultQueryCache(createQueryCache());
    const renameItem = query.write({
      args: t.object({ id: t.string(), name: t.string() }),
      returns: t.object({ id: t.string(), name: t.string() }),
      run: async ({ id, name }) => ({ id, name }),
    });
    const Editor = component("Editor", {
      props: { id: t.string() },
      events: { save: t.object({ name: t.string() }) },
      initial: "idle",
      ctx: { savedName: "" },
      states: {
        idle: {
          on: { save: { to: "saving" } },
        },
        saving: {
          invoke: {
            run: renameItem.from(({ props, event }) => ({
              id: props.id,
              name: event.name,
            })),
            onDone: {
              to: "idle",
              assign: (_, env) => ({
                savedName: (env.event as { name: string }).name,
              }),
            },
            onError: { to: "idle" },
          },
        },
      },
      view: ({ ctx, send }) => (
        <div>
          <span data-testid="saved">{ctx.savedName}</span>
          <button
            data-testid="save"
            onClick={() => send("save", { name: "Renamed" })}
          >
            Save
          </button>
        </div>
      ),
    });

    const app = trackApp(mount(() => <Editor id="9" />));
    (app.container.querySelector('[data-testid="save"]') as HTMLButtonElement).click();
    await flushMicrotasks(20);
    await app.flush();

    expect(textOf(app, "saved")).toBe("Renamed");
  });

  it("updates child component props inside <Each> when query cache invalidates", async () => {
    let completed = false;
    const ItemSchema = t.object({
      id: t.string(),
      title: t.string(),
      done: t.boolean(),
    });
    const listItems = query.read({
      args: t.object({}),
      returns: t.array(ItemSchema),
      run: async () => [{ id: "1", title: "Walk", done: completed }],
    });
    const toggleItem = query.write({
      args: t.object({ id: t.string(), done: t.boolean() }),
      returns: ItemSchema,
      invalidates: [listItems],
      run: async ({ id, done }) => {
        completed = done;
        return { id, title: "Walk", done };
      },
    });
    const ChildRow = component("ChildRow", {
      props: {
        item: ItemSchema,
        onToggle: t.event(ItemSchema),
      },
      view: ({ props, emit }) => (
        <button
          data-testid="toggle"
          onClick={() => emit("onToggle", props.item)}
        >
          {props.item.done ? "done" : "todo"}
        </button>
      ),
    });
    const ListParent = component("ListParent", {
      events: { toggle: t.object({ id: t.string(), done: t.boolean() }) },
      initial: "idle",
      ctx: { pending: null as { id: string; done: boolean } | null },
      states: {
        idle: {
          on: {
            toggle: {
              to: "toggling",
              assign: (_, env) => ({
                pending: env.event,
              }),
            },
          },
        },
        toggling: {
          invoke: {
            run: (ctx) => {
              const item = ctx.pending!;
              return toggleItem.run({ id: item.id, done: !item.done });
            },
            onDone: { to: "idle" },
            onError: { to: "idle" },
          },
        },
      },
      view: ({ send }) => {
        const items = query(listItems, {});
        return (
          <div>
            {items.match({
              loading: () => "loading",
              error: () => "error",
              ready: (list) => (
                <Each items={list} key={(x) => x.id}>
                  {(x) => (
                    <ChildRow
                      item={x}
                      onToggle={(it) => send("toggle", it)}
                    />
                  )}
                </Each>
              ),
            })}
          </div>
        );
      },
    });

    const app = trackApp(mount(() => <ListParent />));
    await flushMicrotasks(20);
    await app.flush();
    expect(textOf(app, "toggle")).toBe("todo");

    button(app, "toggle").click();
    await flushMicrotasks(30);
    await app.flush();
    expect(textOf(app, "toggle")).toBe("done");
  });

  it("reproduces habit-tracker optimistic + invalidates + hideCompleted + Each", async () => {
    savedQueryCache = getDefaultQueryCache();
    const cache = createQueryCache();
    setDefaultQueryCache(cache);

    const HabitSchema = t.object({
      id: t.string(),
      name: t.string(),
      completedToday: t.boolean(),
      streak: t.int(),
    });

    let serverHabits = [
      { id: "1", name: "Morning walk", completedToday: false, streak: 4 },
    ];

    const listHabits = query.read({
      args: t.object({ cadence: t.default(t.string(), "all") }),
      returns: t.array(HabitSchema),
      run: async () => serverHabits.map((h) => ({ ...h })),
    });

    const toggleHabitCheckIn = query.write({
      args: t.object({
        id: t.string(),
        completedToday: t.boolean(),
        cadence: t.default(t.string(), "all"),
      }),
      returns: HabitSchema,
      invalidates: [listHabits],
      optimistic: {
        query: listHabits,
        args: ({ cadence }) => ({ cadence }),
        apply: (items, { id, completedToday }) =>
          items.map((item) =>
            item.id === id
              ? {
                  ...item,
                  completedToday,
                  streak: completedToday ? item.streak + 1 : item.streak - 1,
                }
              : item,
          ),
      },
      run: async ({ id, completedToday }) => {
        serverHabits = serverHabits.map((h) =>
          h.id === id
            ? {
                ...h,
                completedToday,
                streak: completedToday ? h.streak + 1 : h.streak - 1,
              }
            : h,
        );
        return { ...serverHabits[0]! };
      },
    });

    const Prefs = store("Prefs", {
      initial: "ready",
      ctx: { hideCompleted: false },
      events: { toggleHideCompleted: null },
      states: {
        ready: {
          on: {
            toggleHideCompleted: {
              assign: (ctx) => ({ hideCompleted: !ctx.hideCompleted }),
            },
          },
        },
      },
    });

    const Card = component("Card", {
      props: {
        habit: HabitSchema,
        onToggle: t.event(HabitSchema),
      },
      initial: "idle",
      states: { idle: {} },
      view: ({ props, emit }) => (
        <li>
          <button
            data-testid="check"
            type="button"
            onClick={() => emit("onToggle", props.habit)}
          >
            {props.habit.completedToday ? "done" : "todo"}
          </button>
          <span data-testid="streak">{props.habit.streak}</span>
        </li>
      ),
    });

    const hmrWrap = <P extends Record<string, unknown>>(impl: (p: P) => any) => {
      const [getImpl] = createSignal(impl);
      return (p: P) =>
        createMemo(() => {
          const fn = getImpl();
          return untrack(() => fn(p));
        }) as unknown as ReturnType<typeof impl>;
    };

    const HmrCard = hmrWrap(Card);
    const Page = component("Page", {
        stores: { prefs: Prefs },
        events: {
          toggle: t.object({ id: t.string(), completedToday: t.boolean() }),
          toggleHide: null,
        },
        initial: "idle",
        ctx: { pending: null as { id: string; completedToday: boolean } | null },
        states: {
          idle: {
            on: {
              toggle: {
                to: "toggling",
                assign: (_, env) => ({
                  pending: env.event,
                }),
              },
              toggleHide: {
                assign: (_, env) => {
                  env.stores.prefs.send("toggleHideCompleted");
                  return {};
                },
              },
            },
          },
          toggling: {
            invoke: {
              run: (ctx) =>
                toggleHabitCheckIn.run({
                  id: ctx.pending!.id,
                  completedToday: !ctx.pending!.completedToday,
                  cadence: "all",
                }),
              onDone: { to: "idle", assign: () => ({ pending: null }) },
              onError: { to: "idle", assign: () => ({ pending: null }) },
            },
          },
        },
        view: ({ stores, send }) => {
          const habits = query(listHabits, { cadence: "all" });
          return (
            <div>
              <button data-testid="hide" type="button" onClick={() => send("toggleHide")}>
                {stores.prefs.ctx.hideCompleted ? "Show" : "Hide"}
              </button>
              {habits.match({
                loading: () => "loading",
                error: () => "error",
                ready: (items) => {
                  const visible = () =>
                    stores.prefs.ctx.hideCompleted
                      ? items.filter((i) => !i.completedToday)
                      : items;
                  return (
                    <ul>
                      <Each items={visible()} key={(i) => i.id}>
                        {(item) => (
                          <HmrCard
                            habit={item}
                            onToggle={(h) => send("toggle", h)}
                          />
                        )}
                      </Each>
                    </ul>
                  );
                },
              })}
            </div>
          );
        },
      });

    const app = trackApp(mount(() => <Page />, { stores: [Prefs], verify: true }));
    await flushMicrotasks(20);
    await app.flush();
    expect(textOf(app, "check")).toBe("todo");
    expect(textOf(app, "streak")).toBe("4");

    button(app, "check").click();
    await flushMicrotasks(30);
    await app.flush();
    expect(serverHabits[0]!.completedToday).toBe(true);
    expect(textOf(app, "check")).toBe("done");
    expect(textOf(app, "streak")).toBe("5");

    button(app, "hide").click();
    await flushMicrotasks(20);
    await app.flush();
    expect(textOf(app, "hide")).toBe("Show");
    expect(app.container.querySelectorAll("li").length).toBe(0);
  });

  it("attaches declared events schema map and validates payloads at runtime in component", () => {
    const saveSchema = t.object({ name: t.string() });
    const ProfileForm = component("ProfileForm", {
      events: {
        save: saveSchema,
        cancel: null,
      },
      initial: "idle",
      ctx: { saved: "" },
      states: {
        idle: {
          on: {
            save: { assign: (_, env) => ({ saved: env.event.name }) },
            cancel: {},
          },
        },
      },
      examples: [
        {
          steps: [{ send: "save", payload: { name: "Ada" } }, { send: "cancel" }],
          expect: { state: "idle", ctx: { saved: "Ada" } },
        },
      ],
      view: ({ ctx }) => <span data-testid="saved">{ctx.saved}</span>,
    });

    expect(ProfileForm.events).toEqual({ save: saveSchema, cancel: null });
    const app = trackApp(mount(() => <ProfileForm />, { verify: true }));

    expect(() =>
      app.send("save", { name: 123 }),
    ).toThrow();
    expect(() =>
      app.send("cancel", "unexpected"),
    ).toThrow(/does not accept a payload/);

    app.send("save", { name: "Ada" });
    expect(app.snapshot().components[0]?.ctx).toEqual({ saved: "Ada" });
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
