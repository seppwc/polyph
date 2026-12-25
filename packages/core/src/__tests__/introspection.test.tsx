import { afterEach, describe, expect, it } from "vitest";
import {
  Each,
  Link,
  Router,
  component,
  createQueryCache,
  createRouter,
  getDefaultQueryCache,
  mount,
  query,
  route,
  routes,
  setDefaultQueryCache,
  store,
  t,
  type MountedApp,
  type QueryCachePort,
  type RouteRef,
  type StoreInstance,
} from "../index";

describe("Introspection APIs: mount(), snapshot(), log(), replay() (Issue #13)", () => {
  const mountedApps: MountedApp[] = [];
  const activeStores: Array<StoreInstance<any, any, any>> = [];
  let savedQueryCache: QueryCachePort | undefined;

  afterEach(() => {
    while (mountedApps.length > 0) {
      mountedApps.pop()!.unmount();
    }
    while (activeStores.length > 0) {
      activeStores.pop()!.stop();
    }
    if (savedQueryCache !== undefined) {
      setDefaultQueryCache(savedQueryCache);
      savedQueryCache = undefined;
    }
    document.body.innerHTML = "";
  });

  it("returns serializable { component, state, ctx, a11y, query, stores, route } from snapshot()", async () => {
    savedQueryCache = getDefaultQueryCache();
    setDefaultQueryCache(createQueryCache());

    const listTodos = query.read({
      args: t.object({}),
      returns: t.array(t.object({ id: t.string(), title: t.string() })),
      run: async () => [{ id: "1", title: "Write tests" }],
    });

    const Panel = component("Panel", {
      initial: "editing",
      ctx: { count: 1, agreed: true },
      events: { inc: null },
      states: {
        editing: {
          on: { inc: { assign: (ctx) => ({ count: ctx.count + 1 }) } },
        },
      },
      view: ({ ctx }) => {
        const todos = query(listTodos, {});
        return (
          <main>
            <h1>Dashboard</h1>
            <button disabled={ctx.count < 2}>Save</button>
            <input type="checkbox" aria-label="Agree" checked={ctx.agreed} />
            <span aria-hidden="true">Hidden text</span>
            {todos.match({
              loading: () => <p>Loading</p>,
              error: () => <p>Error</p>,
              ready: (items) => (
                <ul>
                  <Each items={items} key={(i) => i.id}>
                    {(item) => <li>{item.title}</li>}
                  </Each>
                </ul>
              ),
            })}
          </main>
        );
      },
    });

    const app = trackApp(mount(() => <Panel />));
    await flushMicrotasks();
    await app.flush();

    const snap = app.snapshot();
    const roundTripped = JSON.parse(JSON.stringify(snap));
    expect(roundTripped).toEqual(snap);

    expect(snap.component).toBe("Panel");
    expect(snap.state).toBe("editing");
    expect(snap.ctx).toEqual({ count: 1, agreed: true });
    expect(snap.route).toBeNull();
    expect(snap.stores).toEqual({});

    expect(snap.a11y).toEqual([
      {
        role: "main",
        name: "",
        children: [
          { role: "heading", name: "Dashboard", level: 1 },
          { role: "button", name: "Save", disabled: true },
          { role: "checkbox", name: "Agree", checked: true },
          {
            role: "list",
            name: "",
            children: [{ role: "listitem", name: "Write tests" }],
          },
        ],
      },
    ]);

    const queryEntries = Object.values(snap.query);
    expect(queryEntries).toHaveLength(1);
    expect(queryEntries[0]).toMatchObject({
      endpoint: listTodos.id,
      args: {},
      status: "ready",
      data: [{ id: "1", title: "Write tests" }],
    });
  });

  it("captures transitions, blocked: guard, and DOM binding writes in app.log()", async () => {
    const Form = component("Form", {
      initial: "editing",
      ctx: { text: "" },
      events: { setText: t.string(), submit: null },
      states: {
        editing: {
          on: {
            setText: { assign: (_, env) => ({ text: env.event }) },
            submit: { to: "submitted", guard: (ctx) => ctx.text.length > 0 },
          },
        },
        submitted: {},
      },
      view: ({ state, ctx, send }) => (
        <div>
          <span data-testid="status">{state}</span>
          <span data-testid="val">{ctx.text}</span>
          <button data-testid="submit" disabled={ctx.text.length === 0} onClick={() => send("submit")}>
            Submit
          </button>
          <button data-testid="fill" onClick={() => send("setText", "hello")}>
            Fill
          </button>
        </div>
      ),
    });

    const app = trackApp(mount(() => <Form />));
    const submitBtn = app.container.querySelector('[data-testid="submit"]') as HTMLButtonElement;
    const fillBtn = app.container.querySelector('[data-testid="fill"]') as HTMLButtonElement;

    // Trigger blocked transition (guard returns false)
    submitBtn.disabled = false;
    submitBtn.click();
    await app.flush();

    // Trigger valid transitions + DOM writes
    fillBtn.click();
    await app.flush();
    submitBtn.click();
    await app.flush();

    const logs = app.log();

    const blocked = logs.filter((e) => e.type === "blocked");
    expect(blocked).toHaveLength(1);
    expect(blocked[0]).toMatchObject({
      type: "blocked",
      state: "editing",
      event: "submit",
      reason: "guard",
      component: "Form",
    });

    const transitions = logs.filter((e) => e.type === "transition");
    expect(transitions).toHaveLength(2);
    expect(transitions[0]).toMatchObject({ event: "setText", to: "editing" });
    expect(transitions[1]).toMatchObject({ event: "submit", from: "editing", to: "submitted" });

    const domWrites = logs.filter((e) => e.type === "dom:write");
    expect(domWrites.length).toBeGreaterThan(0);
    expect(
      domWrites.some(
        (e) =>
          e.type === "dom:write" &&
          (e.mutation === "characterData" || e.mutation === "childList"),
      ),
    ).toBe(true);
    expect(domWrites.some((e) => e.type === "dom:write" && e.mutation === "attributes")).toBe(true);
  });

  it("captures query:* and optimistic apply/rollback events in app.log()", async () => {
    savedQueryCache = getDefaultQueryCache();
    const cache = createQueryCache();
    setDefaultQueryCache(cache);

    const listItems = query.read({
      args: t.object({}),
      returns: t.array(t.string()),
      run: async () => ["a"],
    });

    const addItem = query.write({
      args: t.object({ item: t.string() }),
      returns: t.object({ ok: t.boolean() }),
      optimistic: {
        query: listItems,
        args: {},
        apply: (items, { item }) => [...items, item],
      },
      run: async () => {
        throw new Error("Server rejected");
      },
    });

    const App = component("QueryApp", {
      view: () => {
        const res = query(listItems, {});
        return res.match({
          loading: () => <span>loading</span>,
          error: (e) => <span>{e.message}</span>,
          ready: (items) => <span>{items.join(",")}</span>,
        });
      },
    });

    const app = trackApp(mount(() => <App />, { queryCache: cache }));
    await flushMicrotasks();
    await app.flush();

    await expect(addItem.run({ item: "b" }, { cache })).rejects.toThrow("Server rejected");
    await app.flush();

    const logs = app.log();
    const types = logs.map((e) => e.type);
    expect(types).toContain("query:fetch");
    expect(types).toContain("query:ready");
    expect(types).toContain("query:optimistic:apply");
    expect(types).toContain("query:optimistic:rollback");
    expect(app.container.textContent).toBe("a");
  });

  it("captures nav:navigate, nav:redirect, and nav:blocked events in app.log()", async () => {
    const Session = trackStore(
      store("NavSession", {
        initial: "guest",
        ctx: {},
        states: { guest: {}, authed: {} },
      }),
    );

    const Page = component("Page", {
      view: () => <div data-testid="page">Page</div>,
    });

    let blockedRef!: RouteRef<any, any, any>;
    let secretRef!: RouteRef<any, any, any>;

    const HomePage = component("HomePage", {
      view: () => (
        <div>
          <Link data-testid="go-secret" to={secretRef}>
            Secret
          </Link>
          <Link data-testid="go-blocked" to={blockedRef}>
            Blocked
          </Link>
        </div>
      ),
    });

    const appRoutes = routes({
      home: route("/", { component: HomePage }),
      login: route("/login", { component: Page }),
      secret: route("/secret", {
        component: Page,
        guard: ({ stores, redirect }) =>
          stores.session.state === "authed" ? true : redirect("login"),
      }),
      blocked: route("/blocked", {
        component: Page,
        guard: () => false,
      }),
      notFound: route("*", { component: Page }),
    });

    secretRef = appRoutes.secret();
    blockedRef = appRoutes.blocked();

    const router = createRouter(appRoutes, {
      initialPath: "/",
      stores: { session: Session },
    });

    const app = trackApp(mount(() => <Router router={router} />, { stores: [Session] }));

    (app.container.querySelector('[data-testid="go-blocked"]') as HTMLAnchorElement).click();
    await app.flush();

    (app.container.querySelector('[data-testid="go-secret"]') as HTMLAnchorElement).click();
    await app.flush();

    const logs = app.log();
    expect(logs.some((e) => e.type === "nav:blocked" && e.reason === "guard")).toBe(true);
    expect(logs.some((e) => e.type === "nav:redirect" && e.to === "/login")).toBe(true);
    expect(logs.some((e) => e.type === "nav:navigate" && e.to === "/login")).toBe(true);
  });

  it("reproduces identical final snapshot() via app.replay(log) across components, stores, router, and queries", async () => {
    savedQueryCache = getDefaultQueryCache();

    const getProfile = query.read({
      args: t.object({ id: t.string() }),
      returns: t.object({ name: t.string() }),
      run: async ({ id }) => ({ name: `User:${id}` }),
    });

    const makeSetup = () => {
      const CounterStore = trackStore(
        store("ReplayCounter", {
          initial: "idle",
          ctx: { total: 0 },
          events: { add: t.number() },
          states: {
            idle: {
              on: {
                add: {
                  to: "active",
                  assign: (ctx, env) => ({ total: ctx.total + env.event }),
                },
              },
            },
            active: {
              on: {
                add: {
                  assign: (ctx, env) => ({ total: ctx.total + env.event }),
                },
              },
            },
          },
        }),
      );

      const ChildBadge = component("ChildBadge", {
        initial: "collapsed",
        ctx: { clicks: 0 },
        events: { toggle: null },
        states: {
          collapsed: {
            on: { toggle: { to: "expanded", assign: (ctx) => ({ clicks: ctx.clicks + 1 }) } },
          },
          expanded: {
            on: { toggle: { to: "collapsed", assign: (ctx) => ({ clicks: ctx.clicks + 1 }) } },
          },
        },
        view: ({ state, ctx, send }) => (
          <button data-testid="toggle" aria-expanded={state === "expanded"} onClick={() => send("toggle")}>
            Badge:{state}:{ctx.clicks}
          </button>
        ),
      });

      const HomePage = component("HomePage", {
        stores: { counter: CounterStore },
        initial: "ready",
        ctx: { note: "" },
        events: { setNote: t.string() },
        states: {
          ready: {
            on: {
              setNote: { assign: (_, env) => ({ note: env.event }) },
            },
          },
        },
        view: ({ ctx, stores, send }) => {
          const profile = query(getProfile, { id: "42" });
          return (
            <main>
              <h1>Home</h1>
              <span data-testid="note">{ctx.note}</span>
              <span data-testid="total">{stores.counter.ctx.total}</span>
              <ChildBadge />
              <Link data-testid="to-about" to={appRoutes.about()}>
                About
              </Link>
              <button data-testid="add-note" onClick={() => send("setNote", "replayed")}>
                Note
              </button>
              <button data-testid="inc-store" onClick={() => stores.counter.send("add", 5)}>
                IncStore
              </button>
              {profile.match({
                loading: () => <p>Loading</p>,
                error: () => <p>Error</p>,
                ready: (p) => <p>{p.name}</p>,
              })}
            </main>
          );
        },
      });

      const AboutPage = component("AboutPage", {
        stores: { counter: CounterStore },
        view: ({ stores }) => (
          <main>
            <h1>About</h1>
            <span>Total:{stores.counter.ctx.total}</span>
          </main>
        ),
      });

      const NotFoundPage = component("NotFoundPage", {
        view: () => <div>404</div>,
      });

      const appRoutes = routes({
        home: route("/", { component: HomePage }),
        about: route("/about", { component: AboutPage }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const router = createRouter(appRoutes, { initialPath: "/" });
      return { router, CounterStore };
    };

    // 1. Run original app and record log + final snapshot
    const cache1 = createQueryCache();
    setDefaultQueryCache(cache1);
    const setup1 = makeSetup();
    const app1 = trackApp(
      mount(() => <Router router={setup1.router} />, {
        stores: [setup1.CounterStore],
        queryCache: cache1,
      }),
    );

    await flushMicrotasks();
    await app1.flush();

    (app1.container.querySelector('[data-testid="add-note"]') as HTMLButtonElement).click();
    (app1.container.querySelector('[data-testid="inc-store"]') as HTMLButtonElement).click();
    (app1.container.querySelector('[data-testid="toggle"]') as HTMLButtonElement).click();
    await app1.flush();

    (app1.container.querySelector('[data-testid="to-about"]') as HTMLAnchorElement).click();
    await app1.flush();

    const recordedLog = app1.log();
    const expectedSnapshot = app1.snapshot();

    // 2. Mount a fresh app and replay the recorded log
    const cache2 = createQueryCache();
    setDefaultQueryCache(cache2);
    const setup2 = makeSetup();
    const app2 = trackApp(
      mount(() => <Router router={setup2.router} />, {
        stores: [setup2.CounterStore],
        queryCache: cache2,
      }),
    );

    app2.replay(recordedLog);
    await app2.flush();

    const replayedSnapshot = app2.snapshot();
    expect(replayedSnapshot).toEqual(expectedSnapshot);
  });

  it("returns componentTree, bindings, route table, and query schemas from app.introspect()", async () => {
    savedQueryCache = getDefaultQueryCache();
    const cache = createQueryCache();
    setDefaultQueryCache(cache);

    const getUser = query.read({
      args: t.object({ id: t.string() }),
      returns: t.object({ name: t.string() }),
      run: async ({ id }) => ({ name: `User-${id}` }),
    });

    const AuthStore = trackStore(
      store("IntrospectAuth", {
        initial: "signedIn",
        ctx: { user: "alice" },
        states: { signedIn: {}, signedOut: {} },
      }),
    );

    const ChildTag = component("ChildTag", {
      props: { label: t.string() },
      stores: { auth: AuthStore },
      initial: "active",
      ctx: { count: 1 },
      events: { bump: null },
      states: { active: { on: { bump: { assign: (c) => ({ count: c.count + 1 }) } } } },
      view: ({ props, ctx, stores }) => (
        <span>
          {props.label}:{ctx.count}:{stores.auth.ctx.user}
        </span>
      ),
    });

    const HomeView = component("HomeView", {
      stores: { auth: AuthStore },
      initial: "ready",
      ctx: { title: "Hi" },
      states: { ready: {} },
      view: ({ ctx }) => {
        const u = query(getUser, { id: "1" });
        return (
          <main>
            <h1>{ctx.title}</h1>
            <ChildTag label="badge" />
            {u.match({
              loading: () => <p>loading</p>,
              error: () => <p>err</p>,
              ready: (d) => <p>{d.name}</p>,
            })}
          </main>
        );
      },
    });

    const NotFoundView = component("NotFoundView", {
      view: () => <div>404</div>,
    });

    const appRoutes = routes({
      home: route("/", {
        search: t.object({ q: t.default(t.string(), "") }),
        component: HomeView,
      }),
      detail: route("/users/:id", {
        params: t.object({ id: t.string() }),
        guard: ({ stores }) => stores.auth.state === "signedIn",
        component: HomeView,
      }),
      notFound: route("*", { component: NotFoundView }),
    });

    const router = createRouter(appRoutes, {
      initialPath: "/",
      stores: { auth: AuthStore },
    });

    const app = trackApp(
      mount(() => <Router router={router} />, {
        stores: [AuthStore],
        queryCache: cache,
      }),
    );
    await flushMicrotasks();
    await app.flush();

    const info = app.introspect();
    expect(info.component).toBe("HomeView");
    expect(info.state).toBe("ready");
    expect(info.stores).toMatchObject({
      IntrospectAuth: { store: "IntrospectAuth", state: "signedIn", ctx: { user: "alice" } },
    });

    // Hierarchical component tree
    expect(info.componentTree).toHaveLength(1);
    const rootNode = info.componentTree[0]!;
    expect(rootNode.component).toBe("HomeView");
    expect(rootNode.bindings.stores).toEqual({
      auth: { store: "IntrospectAuth", state: "signedIn" },
    });
    expect(rootNode.children).toHaveLength(1);
    expect(rootNode.children[0]!.component).toBe("ChildTag");
    expect(rootNode.children[0]!.bindings.props).toEqual(["label"]);
    expect(rootNode.children[0]!.bindings.states).toEqual(["active"]);

    // Bindings summary
    expect(info.bindings.components).toHaveLength(2);
    expect(info.bindings.queries.some((q) => q.endpoint === getUser.id)).toBe(true);

    // Route table
    expect(info.routes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "home", pattern: "/", hasGuard: false }),
        expect.objectContaining({ name: "detail", pattern: "/users/:id", hasGuard: true }),
        expect.objectContaining({ name: "notFound", pattern: "*", hasGuard: false }),
      ]),
    );

    // query schemas
    const apiEntry = info.api.find((ep) => ep.id === getUser.id);
    expect(apiEntry).toBeDefined();
    expect(apiEntry!.kind).toBe("read");
    expect(apiEntry!.args).toMatchObject({ kind: "object" });
    expect(apiEntry!.returns).toMatchObject({ kind: "object" });
  });

  it("invokes __POLYPH_DEV_HOOK__ on mount, update, and unmount when present", async () => {
    const events: string[] = [];
    let lastComponent: string | null = null;
    (globalThis as Record<string, unknown>).__POLYPH_DEV_HOOK__ = (ev: {
      type: string;
      introspect?: () => { component: string | null; state: string | null };
    }) => {
      events.push(ev.type);
      if (ev.introspect) {
        lastComponent = ev.introspect().component;
      }
    };

    try {
      const Simple = component("Hooked", {
        initial: "idle",
        ctx: { n: 0 },
        events: { go: null },
        states: {
          idle: { on: { go: { to: "done", assign: () => ({ n: 1 }) } } },
          done: {},
        },
        view: ({ state, send }) => (
          <button data-testid="go" onClick={() => send("go")}>
            {state}
          </button>
        ),
      });

      const app = trackApp(mount(() => <Simple />));
      expect(events).toEqual(["mount"]);
      expect(lastComponent).toBe("Hooked");

      (app.container.querySelector('[data-testid="go"]') as HTMLButtonElement).click();
      await app.flush();
      expect(events).toContain("update");

      app.unmount();
      expect(events[events.length - 1]).toBe("unmount");
    } finally {
      delete (globalThis as Record<string, unknown>).__POLYPH_DEV_HOOK__;
    }
  });

  it("enforces contract.never at runtime via verify() and mount({ verify: true })", async () => {
    const Guarded = component("Guarded", {
      initial: "ok",
      ctx: { count: 0 },
      events: { breakIt: null },
      states: {
        ok: {
          on: {
            breakIt: { assign: () => ({ count: -1 }) },
          },
        },
      },
      contract: {
        never: [(snap) => Number(snap.ctx.count) < 0],
      },
      view: ({ ctx, send }) => (
        <button data-testid="break" onClick={() => send("breakIt")}>
          {ctx.count}
        </button>
      ),
    });

    const app = trackApp(mount(() => <Guarded />));
    expect(app.verify().ok).toBe(true);

    app.send("breakIt");
    await app.flush();
    expect(() => app.verify()).toThrow(/POLYPH_CONTRACT/);
  });

  it.each([
    ["Offline. Try again", (text: string) => <button>{text}. Try again</button>],
    ["Offline!", (text: string) => <button>{text}{"!"}</button>],
    ["Offline now", (text: string) => <button>{text}<b>now</b></button>],
  ])("names a button %j as it reads on screen", (expected, renderButton) => {
    const app = trackApp(mount(() => renderButton("Offline")));

    const [button] = app.snapshot().a11y;

    expect(button).toMatchObject({ role: "button", name: expected });
  });

  function trackApp(app: MountedApp): MountedApp {
    mountedApps.push(app);
    return app;
  }

  function trackStore<S extends StoreInstance<any, any, any>>(s: S): S {
    activeStores.push(s);
    return s;
  }

  async function flushMicrotasks(ticks = 5): Promise<void> {
    for (let i = 0; i < ticks; i += 1) {
      await Promise.resolve();
    }
  }
});
