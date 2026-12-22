import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Scope, component, mount, store } from "../index";

describe("App stores: store(), uses, <Scope>, persist, cross-store events", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
  });

  it("binds stores via uses in view and env, and updates DOM reactively", async () => {
    const SessionStore = store("Session", {
      initial: "guest",
      ctx: { userId: null as string | null, token: null as string | null },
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
        authenticated: {
          on: {
            logout: {
              to: "guest",
              assign: () => ({ userId: null, token: null }),
            },
          },
        },
      },
    });

    const AccountMenu = component("AccountMenu", {
      uses: { session: SessionStore },
      initial: "idle",
      ctx: { lastSeenUser: null as string | null },
      states: {
        idle: {
          on: {
            capture: {
              assign: (_, env) => ({
                lastSeenUser: env.stores.session.ctx.userId,
              }),
            },
          },
        },
      },
      view: ({ ctx, send, stores }) => (
        <div>
          <span data-testid="status">{stores.session.state}</span>
          <span data-testid="user">{stores.session.ctx.userId ?? "none"}</span>
          <span data-testid="captured">{ctx.lastSeenUser ?? "none"}</span>
          <button
            data-testid="login"
            onClick={() =>
              stores.session.send("login", { userId: "u1", token: "tok-1" })
            }
          >
            Log in
          </button>
          <button
            data-testid="logout"
            disabled={!stores.session.can("logout")}
            onClick={stores.session.on("logout")}
          >
            Log out
          </button>
          <button data-testid="capture" onClick={() => send("capture")}>
            Capture
          </button>
        </div>
      ),
    });

    const app = mount(() => <AccountMenu />, { verify: true });

    const status = app.container.querySelector('[data-testid="status"]')!;
    const user = app.container.querySelector('[data-testid="user"]')!;
    const logoutBtn = app.container.querySelector(
      '[data-testid="logout"]',
    ) as HTMLButtonElement;

    expect(status.textContent).toBe("guest");
    expect(user.textContent).toBe("none");
    expect(logoutBtn.disabled).toBe(true);

    (
      app.container.querySelector('[data-testid="login"]') as HTMLButtonElement
    ).click();
    await app.flush();

    expect(status.textContent).toBe("authenticated");
    expect(user.textContent).toBe("u1");
    expect(logoutBtn.disabled).toBe(false);

    (
      app.container.querySelector(
        '[data-testid="capture"]',
      ) as HTMLButtonElement
    ).click();
    await app.flush();
    expect(
      app.container.querySelector('[data-testid="captured"]')?.textContent,
    ).toBe("u1");

    logoutBtn.click();
    await app.flush();

    expect(status.textContent).toBe("guest");
    expect(user.textContent).toBe("none");
    expect(logoutBtn.disabled).toBe(true);

    app.unmount();
    SessionStore.stop();
  });

  it("persists listed ctx keys to localStorage and hydrates on creation", () => {
    const first = store("SessionPersist", {
      initial: "guest",
      ctx: { userId: null as string | null, token: null as string | null },
      persist: ["token"],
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
    });

    first.send("login", { userId: "ada", token: "secret-123" });
    expect(localStorage.getItem("polyph:store:SessionPersist")).toBe(
      JSON.stringify({ token: "secret-123" }),
    );
    first.stop();

    const second = store("SessionPersist", {
      initial: "guest",
      ctx: { userId: null as string | null, token: null as string | null },
      persist: ["token"],
      states: {
        guest: {},
        authenticated: {},
      },
    });

    expect(second.ctx.token).toBe("secret-123");
    // Unlisted keys are not persisted
    expect(second.ctx.userId).toBeNull();
    second.stop();
  });

  it("supports cross-store event subscriptions (on: { 'Session.logout': ... })", () => {
    const Session = store("Session", {
      initial: "authenticated",
      ctx: { userId: "u1" as string | null },
      states: {
        authenticated: {
          on: {
            logout: {
              to: "guest",
              assign: () => ({ userId: null }),
            },
          },
        },
        guest: {},
      },
    });

    const Cart = store("Cart", {
      initial: "active",
      ctx: { items: ["book", "pen"] },
      states: {
        active: {
          on: {
            "Session.logout": {
              to: "empty",
              assign: () => ({ items: [] }),
            },
          },
        },
        empty: {},
      },
    });

    expect(Cart.state).toBe("active");
    expect(Cart.ctx.items).toEqual(["book", "pen"]);

    Session.send("logout");

    expect(Session.state).toBe("guest");
    expect(Cart.state).toBe("empty");
    expect(Cart.ctx.items).toEqual([]);

    Cart.stop();
    Session.stop();
  });

  it("overrides stores in a subtree with <Scope>", async () => {
    const GlobalSession = store("Session", {
      initial: "guest",
      ctx: { label: "GlobalGuest" },
      states: {
        guest: {},
      },
    });

    const MockSession = store("Session", {
      initial: "authenticated",
      ctx: { label: "ScopedAdmin" },
      states: {
        authenticated: {
          on: {
            logout: {
              to: "guest",
              assign: () => ({ label: "ScopedLoggedOut" }),
            },
          },
        },
        guest: {},
      },
    });

    const Badge = component("Badge", {
      uses: { session: GlobalSession },
      view: ({ stores }) => (
        <span data-testid="badge">
          {stores.session.state}:{stores.session.ctx.label}
        </span>
      ),
    });

    const app = mount(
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
    );

    expect(
      app.container.querySelector('[data-testid="outer"]')?.textContent,
    ).toBe("guest:GlobalGuest");
    expect(
      app.container.querySelector('[data-testid="inner"]')?.textContent,
    ).toBe("authenticated:ScopedAdmin");

    MockSession.send("logout");
    await app.flush();

    expect(
      app.container.querySelector('[data-testid="outer"]')?.textContent,
    ).toBe("guest:GlobalGuest");
    expect(
      app.container.querySelector('[data-testid="inner"]')?.textContent,
    ).toBe("guest:ScopedLoggedOut");

    app.unmount();
    GlobalSession.stop();
    MockSession.stop();
  });

  it("includes store state in snapshot() and tagged store events in log()", () => {
    const AuthStore = store("Auth", {
      initial: "guest",
      ctx: { user: null as string | null },
      states: {
        guest: {
          on: {
            login: {
              to: "signedIn",
              assign: (_, env) => ({ user: String(env.event) }),
            },
          },
        },
        signedIn: {},
      },
    });

    const Header = component("Header", {
      uses: { auth: AuthStore },
      view: ({ stores }) => <div>{stores.auth.state}</div>,
    });

    const app = mount(() => <Header />, { verify: true });
    AuthStore.send("login", "ada");

    const snap = app.snapshot();
    expect(snap.stores.Auth).toEqual({
      store: "Auth",
      state: "signedIn",
      ctx: { user: "ada" },
    });

    const events = app.log();
    const authEvents = events.filter((e) => e.store === "Auth");
    expect(authEvents.length).toBeGreaterThanOrEqual(2);
    expect(authEvents[0]).toMatchObject({
      type: "init",
      state: "guest",
      store: "Auth",
    });
    expect(authEvents[1]).toMatchObject({
      type: "transition",
      from: "guest",
      to: "signedIn",
      event: "login",
      payload: "ada",
      store: "Auth",
    });

    app.unmount();
    AuthStore.stop();
  });
});
