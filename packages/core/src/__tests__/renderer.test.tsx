import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignal } from "solid-js";
import {
  Boundary,
  Each,
  component,
  createQueryCache,
  defineApi,
  mount,
  query,
  setDefaultQueryCache,
  t,
} from "../index";

describe("Polyph fine-grained DOM renderer (Issue #10)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("executes view once per component instance and updates only bound DOM nodes", async () => {
    let viewCalls = 0;

    const Counter = component("Counter", {
      props: {
        initialCount: t.default(t.int(), 0),
        onChanged: t.event(t.int()),
      },
      initial: "ready",
      ctx: (props) => ({ count: props.initialCount, label: "Clicks" }),
      states: {
        ready: {
          on: {
            inc: {
              assign: (ctx) => ({ count: ctx.count + 1 }),
            },
          },
        },
      },
      view: ({ ctx, on, emit }) => {
        viewCalls += 1;
        return (
          <div>
            <strong data-testid="label">{ctx.label}</strong>
            <span data-testid="count">{ctx.count}</span>
            <button data-testid="inc" onClick={on("inc")}>
              Add
            </button>
            <button
              data-testid="notify"
              onClick={() => emit("onChanged", ctx.count)}
            >
              Notify
            </button>
          </div>
        );
      },
    });

    const onChanged = vi.fn();
    const app = mount(() => <Counter initialCount={5} onChanged={onChanged} />, {
      verify: true,
    });

    expect(viewCalls).toBe(1);
    const spanBefore = app.container.querySelector('[data-testid="count"]')!;
    const labelBefore = app.container.querySelector('[data-testid="label"]')!;
    expect(spanBefore.textContent).toBe("5");
    expect(labelBefore.textContent).toBe("Clicks");

    const incBtn = app.container.querySelector(
      '[data-testid="inc"]',
    ) as HTMLButtonElement;
    incBtn.click();
    await app.flush();

    expect(viewCalls).toBe(1);
    const spanAfter = app.container.querySelector('[data-testid="count"]')!;
    const labelAfter = app.container.querySelector('[data-testid="label"]')!;
    expect(spanAfter).toBe(spanBefore);
    expect(labelAfter).toBe(labelBefore);
    expect(spanAfter.textContent).toBe("6");

    const notifyBtn = app.container.querySelector(
      '[data-testid="notify"]',
    ) as HTMLButtonElement;
    notifyBtn.click();
    expect(onChanged).toHaveBeenCalledWith(6);
    expect(app.snapshot().components[0]?.emitted).toHaveLength(1);

    app.unmount();
  });

  it("batches multiple synchronous updates into a single microtask flush", async () => {
    let viewCalls = 0;

    const BatchCounter = component("BatchCounter", {
      initial: "idle",
      ctx: { count: 0 },
      states: {
        idle: {
          on: {
            inc: {
              assign: (ctx) => ({ count: ctx.count + 1 }),
            },
          },
        },
      },
      view: ({ ctx, send }) => {
        viewCalls += 1;
        return (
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
        );
      },
    });

    const app = mount(() => <BatchCounter />, { verify: true });
    const span = app.container.querySelector('[data-testid="val"]')!;
    const btn = app.container.querySelector(
      '[data-testid="multi"]',
    ) as HTMLButtonElement;

    btn.click();
    // Synchronous DOM has not flushed yet before microtask
    expect(span.textContent).toBe("0");
    expect(app.snapshot().ctx.count).toBe(3);

    await app.flush();
    expect(span.textContent).toBe("3");
    expect(viewCalls).toBe(1);

    app.unmount();
  });

  it("updates can() reactively on disabled props", async () => {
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
          <button
            data-testid="fill"
            onClick={() => v.send("type", "hello")}
          >
            Fill
          </button>
          <button
            data-testid="submit"
            disabled={!v.can("submit")}
            onClick={v.on("submit")}
          >
            {v.state === "done" ? "Done" : "Submit"}
          </button>
        </div>
      ),
    });

    const app = mount(() => <Guarded />, { verify: true });
    const submitBtn = app.container.querySelector(
      '[data-testid="submit"]',
    ) as HTMLButtonElement;
    const fillBtn = app.container.querySelector(
      '[data-testid="fill"]',
    ) as HTMLButtonElement;

    expect(submitBtn.disabled).toBe(true);
    expect(submitBtn.textContent).toBe("Submit");

    fillBtn.click();
    await app.flush();
    expect(submitBtn.disabled).toBe(false);

    submitBtn.click();
    await app.flush();
    expect(submitBtn.disabled).toBe(true);
    expect(submitBtn.textContent).toBe("Done");

    app.unmount();
  });

  it("reconciles keyed <Each> lists in-place when updating, reordering, adding, and removing", async () => {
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
          on: {
            setItems: {
              assign: (_, env) => ({ items: env.event as Item[] }),
            },
          },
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
            data-testid="update-reorder"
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

    const app = mount(() => <ListApp />, { verify: true });
    const liA1 = app.container.querySelector('li[data-id="a"]')!;
    const liB1 = app.container.querySelector('li[data-id="b"]')!;
    expect(liA1.textContent).toBe("Alpha");
    expect(liB1.textContent).toBe("Beta");

    (
      app.container.querySelector('[data-testid="update-reorder"]') as HTMLButtonElement
    ).click();
    await app.flush();

    const lis = Array.from(app.container.querySelectorAll("li"));
    expect(lis.map((el) => el.getAttribute("data-id"))).toEqual(["b", "c", "a"]);
    expect(lis[0]).toBe(liB1);
    expect(lis[0]!.textContent).toBe("Beta Updated");
    expect(lis[1]!.textContent).toBe("Gamma");
    expect(lis[2]).toBe(liA1);

    app.unmount();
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

    const app = mount(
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
    );

    expect(app.container.querySelector('[data-testid="err"]')?.textContent).toBe(
      "Boom in view",
    );

    (app.container.querySelector('[data-testid="reset"]') as HTMLButtonElement).click();
    await app.flush();

    expect(app.container.querySelector('[data-testid="ok"]')?.textContent).toBe(
      "Recovered",
    );

    app.unmount();
  });

  it("renders query(...).match(...) reactively without re-running view", async () => {
    setDefaultQueryCache(createQueryCache());
    let viewCalls = 0;

    const Todo = t.object({ id: t.string(), title: t.string() });
    const listTodos = defineApi.read({
      args: t.object({}),
      returns: t.array(Todo),
      run: async () => [{ id: "1", title: "Ship Issue #10" }],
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

    const app = mount(() => <TodoList />, { verify: true });
    expect(viewCalls).toBe(1);
    expect(
      app.container.querySelector('[data-testid="loading"]')?.textContent,
    ).toBe("Loading...");

    // Wait for async query fetch + microtask flush
    await new Promise((r) => setTimeout(r, 20));
    await app.flush();

    expect(viewCalls).toBe(1);
    expect(app.container.querySelector("li")?.textContent).toBe("Ship Issue #10");

    app.unmount();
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

    const app = mount(() => <List />, { verify: true });
    const li = app.container.querySelector("li")!;
    li.parentNode!.removeChild(li);

    expect(() => app.verify()).toThrow(/POLYPH_VERIFY/);
    app.unmount();
  });
});
