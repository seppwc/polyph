import { afterEach, describe, expect, it } from "vitest";
import {
  Link,
  Outlet,
  Router,
  component,
  createRouter,
  mount,
  route,
  routes,
  store,
  t,
} from "../index";

describe("Typed Router JSX primitives (<Router>, <Link>, <Outlet>)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("renders routes, validates params/search defaults, navigates via <Link>, and exposes router store in snapshot() & log()", async () => {
    const HomePage = component("HomePage", {
      view: () => (
        <div>
          <h1 data-testid="page">Home</h1>
          <Link data-testid="to-profile" to={appRoutes.users.profile({ userId: "ada" })}>
            Ada Profile
          </Link>
        </div>
      ),
    });

    const UsersLayout = component("UsersLayout", {
      view: () => (
        <div data-testid="users-layout">
          <span>Users</span>
          <Outlet />
        </div>
      ),
    });

    const UserProfile = component("UserProfile", {
      props: { userId: t.string() },
      view: ({ props }) => (
        <div>
          <span data-testid="page">Profile:{props.userId}</span>
          <Link data-testid="to-home" to={appRoutes.home({ search: { q: "all" } })}>
            Home
          </Link>
        </div>
      ),
    });

    const NotFoundPage = component("NotFoundPage", {
      view: () => <div data-testid="page">Not Found</div>,
    });

    const appRoutes = routes({
      home: route("/", {
        search: t.object({ q: t.default(t.string(), "") }),
        component: HomePage,
      }),
      users: route("/users", {
        component: UsersLayout,
        children: {
          profile: route("/:userId", {
            params: t.object({ userId: t.string() }),
            component: UserProfile,
          }),
        },
      }),
      notFound: route("*", {
        component: NotFoundPage,
      }),
    });

    const router = createRouter(appRoutes, { initialPath: "/" });
    const app = mount(() => <Router router={router} />, { verify: true });

    expect(app.container.querySelector('[data-testid="page"]')?.textContent).toBe("Home");

    const snap1 = app.snapshot();
    expect(snap1.route).toEqual({
      name: "home",
      path: "/?q=",
      pathname: "/",
      params: {},
      search: { q: "" },
      matched: ["home"],
    });
    expect(snap1.stores.router).toEqual({
      store: "router",
      state: "ready",
      ctx: snap1.route,
    });

    const link = app.container.querySelector('[data-testid="to-profile"]') as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/users/ada");
    link.click();
    await app.flush();

    expect(app.container.querySelector('[data-testid="users-layout"]')).not.toBeNull();
    expect(app.container.querySelector('[data-testid="page"]')?.textContent).toBe("Profile:ada");

    const snap2 = app.snapshot();
    expect(snap2.route?.name).toBe("users.profile");
    expect(snap2.route?.params).toEqual({ userId: "ada" });
    expect(snap2.route?.matched).toEqual(["users", "users.profile"]);

    const routerLogs = app.log().filter((ev) => ev.store === "router");
    expect(routerLogs).toHaveLength(2);
    expect(routerLogs[0]?.type).toBe("init");
    expect(routerLogs[1]?.type).toBe("transition");
    expect(routerLogs[1]?.event).toBe("navigate");

    app.unmount();
  });

  it("evaluates route guards reading stores and supports nav.go() in enter/invoke", async () => {
    const SessionStore = store("Session", {
      initial: "guest",
      ctx: { user: null as string | null },
      states: {
        guest: {
          on: {
            login: {
              to: "authenticated",
              assign: () => ({ user: "ada" }),
            },
          },
        },
        authenticated: {
          on: {
            logout: {
              to: "guest",
              assign: () => ({ user: null }),
            },
          },
        },
      },
    });

    const LoginPage = component("LoginPage", {
      uses: { session: SessionStore },
      initial: "idle",
      ctx: {},
      states: {
        idle: {
          on: {
            signIn: {
              to: "signingIn",
            },
          },
        },
        signingIn: {
          invoke: {
            src: async () => "ok",
            onDone: {
              to: "done",
              assign: (_, env) => {
                env.stores.session.send("login");
              },
            },
            onError: { to: "idle" },
          },
        },
        done: {
          enter: (_, env) => {
            env.nav.go(appRoutes.dashboard());
          },
        },
      },
      view: ({ send }) => (
        <div>
          <span data-testid="page">Login</span>
          <button data-testid="signin" onClick={() => send("signIn")}>
            Sign In
          </button>
        </div>
      ),
    });

    const DashboardPage = component("DashboardPage", {
      view: () => <div data-testid="page">Dashboard</div>,
    });

    const NotFoundPage = component("NotFoundPage", {
      view: () => <div data-testid="page">Not Found</div>,
    });

    const appRoutes = routes({
      dashboard: route("/dashboard", {
        component: DashboardPage,
        guard: ({ stores }) =>
          stores.session.state === "authenticated" ? true : appRoutes.login(),
      }),
      login: route("/login", {
        component: LoginPage,
      }),
      notFound: route("*", {
        component: NotFoundPage,
      }),
    });

    const router = createRouter(appRoutes, {
      initialPath: "/dashboard",
      stores: { session: SessionStore },
    });

    const app = mount(() => <Router router={router} />, {
      stores: [SessionStore],
      verify: true,
    });

    // Guard redirected unauthenticated user to /login
    expect(app.container.querySelector('[data-testid="page"]')?.textContent).toBe("Login");
    expect(app.snapshot().route?.name).toBe("login");

    // Trigger sign-in -> invoke -> onDone -> enter nav.go(appRoutes.dashboard())
    (app.container.querySelector('[data-testid="signin"]') as HTMLButtonElement).click();
    await app.flush();

    expect(app.container.querySelector('[data-testid="page"]')?.textContent).toBe("Dashboard");
    expect(app.snapshot().route?.name).toBe("dashboard");

    app.unmount();
  });
});
