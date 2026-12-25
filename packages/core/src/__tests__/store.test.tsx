import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Scope, component, mount, store, t, type MountedApp, type StoreInstance } from "../index";

describe("App stores: store(), stores, <Scope>, persist, cross-store events", () => {
  const mountedApps: MountedApp[] = [];
  const activeStores: Array<StoreInstance<any, any, any>> = [];

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    while (mountedApps.length > 0) {
      mountedApps.pop()!.unmount();
    }
    while (activeStores.length > 0) {
      activeStores.pop()!.stop();
    }
    document.body.innerHTML = "";
    localStorage.clear();
  });

  it("binds stores via stores in view and updates DOM reactively", async () => {
    const SessionStore = trackStore(
      store("SessionView", {
        initial: "guest",
        ctx: { userId: null as string | null },
        events: { login: t.string(), logout: null },
        states: {
          guest: {
            on: {
              login: {
                to: "authenticated",
                assign: (_, env) => ({ userId: env.event }),
              },
            },
          },
          authenticated: {
            on: {
              logout: { to: "guest", assign: () => ({ userId: null }) },
            },
          },
        },
      }),
    );
    const AccountMenu = component("AccountMenu", {
      stores: { session: SessionStore },
      view: ({ stores }) => (
        <div>
          <span data-testid="status">{stores.session.state}</span>
          <span data-testid="user">{stores.session.ctx.userId ?? "none"}</span>
          <button data-testid="login" onClick={() => stores.session.send("login", "u1")}>
            Log in
          </button>
          <button
            data-testid="logout"
            disabled={!stores.session.can("logout")}
            onClick={() => stores.session.send("logout")}
          >
            Log out
          </button>
        </div>
      ),
    });
    const app = trackApp(mount(() => <AccountMenu />, { verify: true }));
    const logoutBtn = button(app, "logout");

    expect(textOf(app, "status")).toBe("guest");
    expect(logoutBtn.disabled).toBe(true);

    button(app, "login").click();
    await app.flush();
    expect(textOf(app, "status")).toBe("authenticated");
    expect(textOf(app, "user")).toBe("u1");
    expect(logoutBtn.disabled).toBe(false);

    logoutBtn.click();
    await app.flush();
    expect(textOf(app, "status")).toBe("guest");
    expect(textOf(app, "user")).toBe("none");
  });

  it("exposes bound stores in component machine env.stores", async () => {
    const SessionStore = trackStore(
      store("SessionEnv", {
        initial: "authenticated",
        ctx: { userId: "ada" },
        states: { authenticated: {} },
      }),
    );
    const Capture = component("Capture", {
      stores: { session: SessionStore },
      initial: "idle",
      ctx: { captured: null as string | null },
      events: { capture: null },
      states: {
        idle: {
          on: {
            capture: {
              assign: (_, env) => ({ captured: env.stores.session.ctx.userId }),
            },
          },
        },
      },
      view: ({ ctx, send }) => (
        <div>
          <span data-testid="captured">{ctx.captured ?? "none"}</span>
          <button data-testid="capture" onClick={() => send("capture")}>
            Capture
          </button>
        </div>
      ),
    });
    const app = trackApp(mount(() => <Capture />, { verify: true }));

    button(app, "capture").click();
    await app.flush();

    expect(textOf(app, "captured")).toBe("ada");
  });

  it("persists listed ctx keys to localStorage and hydrates on creation", () => {
    const first = trackStore(
      store("SessionPersist", {
        initial: "guest",
        ctx: { userId: null as string | null, token: null as string | null },
        persist: ["token"],
        events: {
          login: t.object({ userId: t.string(), token: t.string() }),
        },
        states: {
          guest: {
            on: {
              login: {
                to: "authenticated",
                assign: (_, env) => ({
                  userId: env.event.userId,
                  token: env.event.token,
                }),
              },
            },
          },
          authenticated: {},
        },
      }),
    );

    first.send("login", { userId: "ada", token: "secret-123" });
    first.stop();

    const second = trackStore(
      store("SessionPersist", {
        initial: "guest",
        ctx: { userId: null as string | null, token: null as string | null },
        persist: ["token"],
        states: { guest: {}, authenticated: {} },
      }),
    );

    expect(second.ctx.token).toBe("secret-123");
    expect(second.ctx.userId).toBeNull();
  });

  it("falls back to initial ctx when persisted localStorage JSON is invalid", () => {
    localStorage.setItem("polyph:store:CorruptStore", "{not-valid-json");

    const s = trackStore(
      store("CorruptStore", {
        initial: "idle",
        ctx: { theme: "light" },
        persist: ["theme"],
        states: { idle: {} },
      }),
    );

    expect(s.ctx.theme).toBe("light");
  });

  it("supports cross-store event subscriptions", () => {
    const Session = trackStore(
      store("Session", {
        initial: "authenticated",
        ctx: { userId: "u1" as string | null },
        events: { logout: null },
        states: {
          authenticated: {
            on: { logout: { to: "guest", assign: () => ({ userId: null }) } },
          },
          guest: {},
        },
      }),
    );
    const Cart = trackStore(
      store("Cart", {
        initial: "active",
        ctx: { items: ["book", "pen"] },
        events: { "Session.logout": Session.events.logout },
        states: {
          active: {
            on: {
              "Session.logout": { to: "empty", assign: () => ({ items: [] }) },
            },
          },
          empty: {},
        },
      }),
    );

    Session.send("logout");

    expect(Session.state).toBe("guest");
    expect(Cart.state).toBe("empty");
    expect(Cart.ctx.items).toEqual([]);
  });

  it("overrides stores in a subtree with <Scope>", async () => {
    const GlobalSession = trackStore(
      store("SessionGlobal", {
        initial: "guest",
        ctx: { label: "GlobalGuest" },
        states: { guest: {} },
      }),
    );
    const MockSession = trackStore(
      store("SessionMock", {
        initial: "authenticated",
        ctx: { label: "ScopedAdmin" },
        events: { logout: null },
        states: {
          authenticated: {
            on: { logout: { to: "guest", assign: () => ({ label: "ScopedLoggedOut" }) } },
          },
          guest: {},
        },
      }),
    );
    const Badge = component("Badge", {
      stores: { session: GlobalSession },
      view: ({ stores }) => (
        <span>
          {stores.session.state}:{stores.session.ctx.label}
        </span>
      ),
    });
    const app = trackApp(
      mount(
        () => (
          <div>
            <div data-testid="outer">
              <Badge />
            </div>
            <Scope stores={{ session: MockSession }}>
              <div data-testid="inner">
                <Badge />
              </div>
            </Scope>
          </div>
        ),
        { verify: true },
      ),
    );

    expect(textOf(app, "outer")).toBe("guest:GlobalGuest");
    expect(textOf(app, "inner")).toBe("authenticated:ScopedAdmin");

    MockSession.send("logout");
    await app.flush();

    expect(textOf(app, "outer")).toBe("guest:GlobalGuest");
    expect(textOf(app, "inner")).toBe("guest:ScopedLoggedOut");
  });

  it("merges nested <Scope> overrides with parent scope", () => {
    const StoreA = trackStore(
      store("StoreA", { initial: "ready", ctx: { v: "a1" }, states: { ready: {} } }),
    );
    const StoreAOverride = trackStore(
      store("StoreAOverride", { initial: "ready", ctx: { v: "a2" }, states: { ready: {} } }),
    );
    const StoreB = trackStore(
      store("StoreB", { initial: "ready", ctx: { v: "b1" }, states: { ready: {} } }),
    );
    const StoreBOverride = trackStore(
      store("StoreBOverride", { initial: "ready", ctx: { v: "b2" }, states: { ready: {} } }),
    );
    const Reader = component("Reader", {
      stores: { a: StoreA, b: StoreB },
      view: ({ stores }) => (
        <span data-testid="vals">
          {stores.a.ctx.v}:{stores.b.ctx.v}
        </span>
      ),
    });

    const app = trackApp(
      mount(
        () => (
          <Scope stores={{ a: StoreAOverride }}>
            <Scope stores={{ b: StoreBOverride }}>
              <Reader />
            </Scope>
          </Scope>
        ),
        { verify: true },
      ),
    );

    expect(textOf(app, "vals")).toBe("a2:b2");
  });

  it("includes store state in app.snapshot().stores", () => {
    const AuthStore = trackStore(
      store("AuthSnap", {
        initial: "guest",
        ctx: { user: null as string | null },
        events: { login: t.string() },
        states: {
          guest: {
            on: { login: { to: "signedIn", assign: (_, env) => ({ user: env.event }) } },
          },
          signedIn: {},
        },
      }),
    );
    const Header = component("Header", {
      stores: { auth: AuthStore },
      view: ({ stores }) => <div>{stores.auth.state}</div>,
    });
    const app = trackApp(mount(() => <Header />, { verify: true }));

    AuthStore.send("login", "ada");

    expect(app.snapshot().stores.AuthSnap).toEqual({
      store: "AuthSnap",
      state: "signedIn",
      ctx: { user: "ada" },
    });
  });

  it("includes tagged store events in app.log()", () => {
    const AuthStore = trackStore(
      store("AuthLog", {
        initial: "guest",
        ctx: { user: null as string | null },
        events: { login: t.string() },
        states: {
          guest: {
            on: { login: { to: "signedIn", assign: (_, env) => ({ user: env.event }) } },
          },
          signedIn: {},
        },
      }),
    );
    const Header = component("Header", {
      stores: { auth: AuthStore },
      view: ({ stores }) => <div>{stores.auth.state}</div>,
    });
    const app = trackApp(mount(() => <Header />, { verify: true }));

    AuthStore.send("login", "ada");

    const authEvents = app.log().filter((e) => "store" in e && e.store === "AuthLog");
    expect(authEvents[0]).toMatchObject({
      type: "init",
      state: "guest",
      store: "AuthLog",
    });
    expect(authEvents[1]).toMatchObject({
      type: "transition",
      from: "guest",
      to: "signedIn",
      event: "login",
      payload: "ada",
      store: "AuthLog",
    });
  });

  it("stops receiving cross-store events after store.stop()", () => {
    const Source = trackStore(
      store("Source", {
        initial: "idle",
        ctx: {},
        events: { ping: null },
        states: { idle: { on: { ping: { to: "done" } } }, done: {} },
      }),
    );
    const Listener = trackStore(
      store("Listener", {
        initial: "waiting",
        ctx: {},
        events: { "Source.ping": Source.events.ping },
        states: { waiting: { on: { "Source.ping": { to: "received" } } }, received: {} },
      }),
    );

    Listener.stop();
    Source.send("ping");

    expect(Listener.state).toBe("waiting");
  });

  it("types cross-store event payloads from the source store", () => {
    const Source = trackStore(
      store("TypedSource", {
        initial: "idle",
        ctx: {},
        events: {
          updated: t.object({ count: t.int() }),
        },
        states: { idle: { on: { updated: {} } } },
      }),
    );
    const Receiver = trackStore(
      store("TypedReceiver", {
        initial: "idle",
        ctx: { lastCount: 0 },
        events: {
          "TypedSource.updated": Source.events.updated,
        },
        states: {
          idle: {
            on: {
              "TypedSource.updated": {
                assign: (_, env) => ({ lastCount: env.event.count }),
              },
            },
          },
        },
      }),
    );

    Source.send("updated", { count: 42 });

    expect(Receiver.ctx.lastCount).toBe(42);
  });

  it("keeps earlier ctx values intact when the view reconciles nested updates", async () => {
    const History = store("History", {
      initial: "ready",
      ctx: { item: { title: "first" }, previous: null as { title: string } | null },
      events: { rename: t.string() },
      states: {
        ready: {
          on: {
            rename: {
              assign: (ctx, env) => ({
                item: { title: env.event },
                previous: ctx.item,
              }),
            },
          },
        },
      },
    });
    const View = component("View", {
      stores: { history: History },
      view: ({ stores }) => <div>{stores.history.ctx.item.title}</div>,
    });
    const app = trackApp(mount(() => <View />, { verify: true }));

    History.send("rename", "second");
    await app.flush();

    expect(History.ctx.previous).toEqual({ title: "first" });
    expect(app.container.textContent).toBe("second");
  });

  it("finishes a transition before handling events its subscribers send back", () => {
    const entered: string[] = [];
    const Ping = store("Ping", {
      initial: "a",
      ctx: {},
      events: { go: null, "Pong.reply": null },
      states: {
        a: { on: { go: { to: "b" } } },
        b: {
          enter: () => void entered.push("b"),
          on: { "Pong.reply": { to: "c" } },
        },
        c: { enter: () => void entered.push("c") },
      },
    });
    const Pong = store("Pong", {
      initial: "idle",
      ctx: {},
      events: { reply: null, "Ping.go": null },
      states: {
        idle: {
          on: { "Ping.go": { assign: () => void Pong.send("reply") }, reply: {} },
        },
      },
    }) as StoreInstance<any, any, any>;
    activeStores.push(Ping, Pong);

    Ping.send("go");

    expect(entered).toEqual(["b", "c"]);
    expect(Ping.state).toBe("c");
  });

  it("writes to storage only when a persisted key changes", () => {
    const written: string[] = [];
    const Prefs = store(
      "Prefs",
      {
        initial: "ready",
        ctx: { theme: "light", hovered: false },
        events: { hover: null, dark: null },
        persist: ["theme"],
        states: {
          ready: {
            on: {
              hover: { assign: () => ({ hovered: true }) },
              dark: { assign: () => ({ theme: "dark" }) },
            },
          },
        },
      },
      {
        storage: {
          getItem: () => null,
          setItem: (_key, value) => void written.push(value),
        },
      },
    );
    activeStores.push(Prefs);

    Prefs.send("hover");
    Prefs.send("dark");

    expect(written).toEqual(['{"theme":"dark"}']);
  });

  it("shows the latest store state in a component mounted before the next flush", () => {
    const Counter = store("Counter", {
      initial: "ready",
      ctx: { count: 0 },
      events: { inc: null },
      states: {
        ready: { on: { inc: { assign: (ctx) => ({ count: ctx.count + 1 }) } } },
      },
    });
    const Count = component("Count", {
      stores: { counter: Counter },
      view: ({ stores }) => <span>{stores.counter.ctx.count}</span>,
    });
    trackApp(mount(() => <Count />));

    Counter.send("inc");
    const later = trackApp(mount(() => <Count />));

    expect(later.container.textContent).toBe("1");
  });

  it("throws when store() is called with an empty name", () => {
    expect(() =>
      store("", {
        initial: "idle",
        ctx: {},
        states: { idle: {} },
      }),
    ).toThrow(/requires a non-empty store name/);
  });

  it("types state names in store and component definitions", () => {
    const defineStore = () =>
      store("Typo", {
        initial: "guest",
        ctx: {},
        events: { login: null },
        // @ts-expect-error "membr" is not a state
        states: { guest: { on: { login: { to: "membr" } } }, member: {} },
      });
    const Typo = component("Typo", {
      initial: "guest",
      events: { login: null },
      // @ts-expect-error "membr" is not a state
      states: { guest: { on: { login: { to: "membr" } } }, member: {} },
      view: () => <p />,
    });

    expect(defineStore).toThrow('Invalid transition target "membr"');
    expect(() => mount(() => <Typo />)).toThrow('Invalid transition target "membr"');
  });

  function trackApp(app: MountedApp): MountedApp {
    mountedApps.push(app);
    return app;
  }

  function trackStore<S extends StoreInstance<any, any, any>>(s: S): S {
    activeStores.push(s);
    return s;
  }

  function button(app: MountedApp, testId: string): HTMLButtonElement {
    return app.container.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement;
  }

  function textOf(app: MountedApp, testId: string): string | null | undefined {
    return app.container.querySelector(`[data-testid="${testId}"]`)?.textContent;
  }
});
