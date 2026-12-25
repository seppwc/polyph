import { afterEach, describe, expect, it } from "vitest";
import {
  Boundary,
  Link,
  Outlet,
  Router,
  component,
  createRouter,
  lazy,
  route,
  routes,
  store,
  t,
  useRoute,
  useRouter,
  mount,
  type MountedApp,
  type RouteGuardResult,
  type RouteRef,
  type StoreInstance,
} from "../index";

describe("Typed Router JSX primitives (<Router>, <Link>, <Outlet>)", () => {
  const mountedApps: MountedApp[] = [];
  const activeStores: Array<StoreInstance<any, any, any>> = [];

  const FallbackNotFound = component("FallbackNotFound", {
    view: () => <div data-testid="page">Not Found</div>,
  });

  afterEach(() => {
    while (mountedApps.length > 0) {
      mountedApps.pop()!.unmount();
    }
    while (activeStores.length > 0) {
      activeStores.pop()!.stop();
    }
    document.body.innerHTML = "";
  });

  it("renders matched route with search defaults and exposes route in snapshot()", () => {
    const HomePage = component("HomePage", {
      view: () => <h1 data-testid="page">Home</h1>,
    });
    const appRoutes = routes({
      home: route("/", {
        search: t.object({ q: t.default(t.string(), "") }),
        component: HomePage,
      }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/" });

    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));

    expect(textOf(app, "page")).toBe("Home");
    const snap = app.snapshot();
    expect(snap.route).toEqual({
      name: "home",
      path: "/?q=",
      pathname: "/",
      params: {},
      search: { q: "" },
      matched: ["home"],
    });
    expect(snap.stores.router).toEqual({
      store: "router",
      state: "ready",
      ctx: snap.route,
    });
  });

  it("navigates via <Link> and renders nested <Outlet> with route params", async () => {
    const UsersLayout = component("UsersLayout", {
      view: () => (
        <div data-testid="users-layout">
          <Outlet />
        </div>
      ),
    });
    const UserProfile = component("UserProfile", {
      props: { userId: t.string() },
      view: ({ props }) => <span data-testid="page">Profile:{props.userId}</span>,
    });
    let profileRef!: RouteRef<any, any, any>;
    const HomePage = component("HomePage", {
      view: () => (
        <Link data-testid="to-profile" to={profileRef}>
          Ada Profile
        </Link>
      ),
    });
    const appRoutes = routes({
      home: route("/", { component: HomePage }),
      users: route("/users", {
        component: UsersLayout,
        children: {
          profile: route("/:userId", {
            params: t.object({ userId: t.string() }),
            component: UserProfile,
          }),
        },
      }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    profileRef = appRoutes.users.profile({ userId: "ada" });
    const router = createRouter(appRoutes, { initialPath: "/" });
    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));
    const link = anchor(app, "to-profile");

    expect(link.getAttribute("href")).toBe("/users/ada");
    link.click();
    await app.flush();

    expect(app.container.querySelector('[data-testid="users-layout"]')).not.toBeNull();
    expect(textOf(app, "page")).toBe("Profile:ada");
    expect(app.snapshot().route?.matched).toEqual(["users", "users.profile"]);
    expect(app.snapshot().route?.params).toEqual({ userId: "ada" });
  });

  it("keeps a layout mounted while its child route changes", async () => {
    let layoutMounts = 0;
    const Layout = component("Layout", {
      view: () => {
        layoutMounts += 1;
        return (
          <main>
            <Outlet />
          </main>
        );
      },
    });
    const UserPage = component("UserPage", {
      props: { userId: t.string() },
      initial: "ready",
      ctx: (props) => ({ loadedFor: props.userId }),
      states: { ready: {} },
      view: ({ ctx }) => <div data-testid="page">{ctx.loadedFor}</div>,
    });
    const appRoutes = routes({
      users: route("/users", {
        component: Layout,
        children: {
          profile: route("/:userId", {
            params: t.object({ userId: t.string() }),
            component: UserPage,
          }),
        },
      }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/users/ada" });
    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));

    router.navigate(appRoutes.users.profile({ userId: "grace" }));
    await app.flush();

    expect(textOf(app, "page")).toBe("grace");
    expect(layoutMounts).toBe(1);
  });

  it("updates search props without remounting the page", async () => {
    let pageMounts = 0;
    const SearchPage = component("SearchPage", {
      props: { search: t.object({ q: t.string() }) },
      view: ({ props }) => {
        pageMounts += 1;
        return <div data-testid="page">{props.search.q}</div>;
      },
    });
    const appRoutes = routes({
      find: route("/find", {
        search: t.object({ q: t.string() }),
        component: SearchPage,
      }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/find?q=one" });
    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));

    router.navigate(appRoutes.find({ search: { q: "two" } }));
    await app.flush();

    expect(textOf(app, "page")).toBe("two");
    expect(pageMounts).toBe(1);
  });

  it("leaves a page without passing it the next route's params", async () => {
    const ItemPage = component("ItemPage", {
      props: { itemId: t.string() },
      view: ({ props }) => <div data-testid="page">{props.itemId}</div>,
    });
    const appRoutes = routes({
      item: route("/items/:itemId", {
        params: t.object({ itemId: t.string() }),
        component: ItemPage,
      }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/items/1" });
    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));

    router.navigate(appRoutes.notFound());
    await app.flush();

    expect(textOf(app, "page")).toBe("Not Found");
  });

  it("records router init and navigate transitions in app.log()", async () => {
    const HomePage = component("HomePage", {
      view: () => <Link data-testid="to-about" to={appRoutes.about()}>About</Link>,
    });
    const AboutPage = component("AboutPage", {
      view: () => <div data-testid="page">About</div>,
    });
    const appRoutes = routes({
      home: route("/", { component: HomePage }),
      about: route("/about", { component: AboutPage }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/" });
    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));

    anchor(app, "to-about").click();
    await app.flush();

    const routerLogs = app.log().filter((ev) => "store" in ev && ev.store === "router");
    expect(routerLogs).toHaveLength(2);
    expect(routerLogs[0]).toMatchObject({ type: "init" });
    expect(routerLogs[1]).toMatchObject({ type: "transition", event: "navigate" });
  });

  it("renders catch-all route when path does not match specific routes", () => {
    const HomePage = component("HomePage", {
      view: () => <div data-testid="page">Home</div>,
    });
    const appRoutes = routes({
      home: route("/", { component: HomePage }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/missing/page" });

    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));

    expect(textOf(app, "page")).toBe("Not Found");
  });

  it("redirects navigation when route guard returns a RouteRef", () => {
    const SessionStore = trackStore(
      store("SessionGuard", {
        initial: "guest",
        ctx: {},
        states: { guest: {}, authenticated: {} },
      }),
    );
    const LoginPage = component("LoginPage", {
      view: () => <div data-testid="page">Login</div>,
    });
    const DashboardPage = component("DashboardPage", {
      view: () => <div data-testid="page">Dashboard</div>,
    });
    const appRoutes = routes({
      dashboard: route("/dashboard", {
        component: DashboardPage,
        guard: ({ stores }): RouteGuardResult =>
          stores.session.state === "authenticated" ? true : appRoutes.login(),
      }),
      login: route("/login", { component: LoginPage }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, {
      initialPath: "/dashboard",
      stores: { session: SessionStore },
    });

    const app = trackApp(
      mount(() => <Router router={router} />, { stores: [SessionStore], verify: true }),
    );

    expect(textOf(app, "page")).toBe("Login");
    expect(app.snapshot().route?.name).toBe("login");
  });

  it("navigates via state.redirect after async invoke", async () => {
    const LoginPage = component("LoginPage", {
      initial: "idle",
      ctx: {},
      events: { signIn: null },
      states: {
        idle: { on: { signIn: { to: "signingIn" } } },
        signingIn: {
          invoke: {
            run: async () => "ok",
            onDone: { to: "done" },
            onError: { to: "idle" },
          },
        },
        done: {
          redirect: (): RouteRef<any, any, any> => appRoutes.dashboard(),
        },
      },
      view: ({ send }) => (
        <button data-testid="signin" onClick={() => send("signIn")}>
          Sign In
        </button>
      ),
    });
    const DashboardPage = component("DashboardPage", {
      view: () => <div data-testid="page">Dashboard</div>,
    });
    const appRoutes = routes({
      login: route("/login", { component: LoginPage }),
      dashboard: route("/dashboard", { component: DashboardPage }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/login" });
    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));

    (app.container.querySelector('[data-testid="signin"]') as HTMLButtonElement).click();
    await app.flush();

    expect(textOf(app, "page")).toBe("Dashboard");
    expect(app.snapshot().route?.name).toBe("dashboard");
  });

  it("provides current router and route via useRouter() and useRoute()", () => {
    let capturedPath = "";
    let hasSameRouter = false;
    const HookPage = component("HookPage", {
      view: () => {
        const r = useRouter();
        const current = useRoute();
        hasSameRouter = r === router;
        capturedPath = current.pathname;
        return <span data-testid="path">{current.pathname}</span>;
      },
    });
    const appRoutes = routes({
      item: route("/items", { component: HookPage }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/items" });

    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));

    expect(hasSameRouter).toBe(true);
    expect(capturedPath).toBe("/items");
    expect(textOf(app, "path")).toBe("/items");
  });

  it("throws when useRouter() or useRoute() is called outside <Router>", () => {
    const OutsideRouter = component("OutsideRouter", {
      view: () => {
        useRouter();
        return <div />;
      },
    });
    const OutsideRoute = component("OutsideRoute", {
      view: () => {
        useRoute();
        return <div />;
      },
    });

    expect(() => mount(() => <OutsideRouter />)).toThrow(/inside <Router/);
    expect(() => mount(() => <OutsideRoute />)).toThrow(/inside <Router/);
  });

  it.each([
    { label: "metaKey", init: { metaKey: true } },
    { label: "ctrlKey", init: { ctrlKey: true } },
    { label: "shiftKey", init: { shiftKey: true } },
    { label: "altKey", init: { altKey: true } },
    { label: "non-primary button", init: { button: 1 } },
  ])("ignores <Link> click with $label", async ({ init }) => {
    const HomePage = component("HomePage", {
      view: () => <Link data-testid="to-about" to={appRoutes.about()}>About</Link>,
    });
    const AboutPage = component("AboutPage", {
      view: () => <div data-testid="about">About</div>,
    });
    const appRoutes = routes({
      home: route("/", { component: HomePage }),
      about: route("/about", { component: AboutPage }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/" });
    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));

    anchor(app, "to-about").dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, ...init }),
    );
    await app.flush();

    expect(app.snapshot().route?.name).toBe("home");
  });

  it("ignores <Link> click when target is _blank or onClick calls preventDefault()", async () => {
    const HomePage = component("HomePage", {
      view: () => (
        <div>
          <Link data-testid="blank" target="_blank" to={appRoutes.about()}>
            Blank
          </Link>
          <Link
            data-testid="prevented"
            onClick={(e) => e.preventDefault()}
            to={appRoutes.about()}
          >
            Prevented
          </Link>
        </div>
      ),
    });
    const AboutPage = component("AboutPage", {
      view: () => <div />,
    });
    const appRoutes = routes({
      home: route("/", { component: HomePage }),
      about: route("/about", { component: AboutPage }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/" });
    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));

    anchor(app, "blank").click();
    anchor(app, "prevented").click();
    await app.flush();

    expect(app.snapshot().route?.name).toBe("home");
  });

  it("navigates with replace when <Link replace> is clicked", async () => {
    const HomePage = component("HomePage", {
      view: () => (
        <Link data-testid="to-about" replace to={appRoutes.about()}>
          About
        </Link>
      ),
    });
    const AboutPage = component("AboutPage", {
      view: () => <div data-testid="page">About</div>,
    });
    const appRoutes = routes({
      home: route("/", { component: HomePage }),
      about: route("/about", { component: AboutPage }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/" });
    const app = trackApp(mount(() => <Router router={router} />, { verify: true }));

    anchor(app, "to-about").click();
    await app.flush();

    expect(textOf(app, "page")).toBe("About");
    expect(app.snapshot().route?.name).toBe("about");
  });

  it("titles the page after the deepest route that has a title", async () => {
    document.title = "My app";
    const Page = component("Page", { view: () => <p>Page</p> });
    const Layout = component("Layout", { view: () => <Outlet /> });
    const appRoutes = routes({
      home: route("/", { component: Page }),
      todos: route("/todos", {
        title: "Todos",
        component: Layout,
        children: {
          list: route("/", { component: Page }),
          detail: route("/:id", {
            params: t.object({ id: t.string() }),
            title: ({ params }) => `Todo ${params.id}`,
            component: Page,
          }),
        },
      }),
      notFound: route("*", { component: FallbackNotFound, title: "Not found" }),
    });
    const router = createRouter(appRoutes, { initialPath: "/todos/7" });
    const app = trackApp(mount(() => <Router router={router} />));
    const titles = [document.title];

    for (const path of ["/todos", "/nowhere", "/"]) {
      router.replayPath!(path);
      await app.flush();
      titles.push(document.title);
    }

    expect(titles).toEqual(["Todo 7", "Todos", "Not found", "My app"]);
  });

  it("loads a lazy page once, when it is first shown", async () => {
    let loadCount = 0;
    const Page = component("Page", {
      props: { id: t.string() },
      view: ({ props }) => <p data-testid="page">{props.id}</p>,
    });
    const appRoutes = routes({
      home: route("/", { component: FallbackNotFound }),
      page: route("/:id", {
        params: t.object({ id: t.string() }),
        component: lazy(
          async () => {
            loadCount += 1;
            await settle();
            return Page;
          },
          { loading: () => <p data-testid="page">Loading</p> },
        ),
      }),
      notFound: route("*", { component: FallbackNotFound }),
    });
    const router = createRouter(appRoutes, { initialPath: "/" });
    const app = trackApp(mount(() => <Router router={router} />));
    const counts = [loadCount];

    router.navigate(appRoutes.page({ id: "1" }));
    await app.flush();
    const whileLoading = textOf(app, "page");
    await settle();
    await settle();
    const afterLoading = textOf(app, "page");
    router.navigate(appRoutes.page({ id: "2" }));
    await app.flush();
    counts.push(loadCount);

    expect([whileLoading, afterLoading, textOf(app, "page")]).toEqual([
      "Loading",
      "1",
      "2",
    ]);
    expect(counts).toEqual([0, 1]);
  });

  it("offers to load a lazy page again after a failure", async () => {
    const attempts = [
      () => Promise.reject(new Error("Offline")),
      () => Promise.resolve(FallbackNotFound),
    ];
    const Page = lazy(() => attempts.shift()!(), {
      error: (error, retry) => (
        <button data-testid="page" onClick={retry}>
          {error.message}
        </button>
      ),
    });
    const app = trackApp(mount(() => <Page />));
    await settle();
    const afterFailure = textOf(app, "page");

    app.container.querySelector("button")!.click();
    await settle();

    expect([afterFailure, textOf(app, "page")]).toEqual(["Offline", "Not Found"]);
  });

  it("sends a failed load to the nearest boundary without an error view", async () => {
    const Page = lazy(() => Promise.reject(new Error("Offline")));
    const app = trackApp(
      mount(() => (
        <Boundary fallback={(error) => <p data-testid="page">{error.message}</p>}>
          <Page />
        </Boundary>
      )),
    );

    await settle();

    expect(textOf(app, "page")).toBe("Offline");
  });

  function settle(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  function trackApp(app: MountedApp): MountedApp {
    mountedApps.push(app);
    return app;
  }

  function trackStore<S extends StoreInstance<any, any, any>>(s: S): S {
    activeStores.push(s);
    return s;
  }

  function anchor(app: MountedApp, testId: string): HTMLAnchorElement {
    return app.container.querySelector(`[data-testid="${testId}"]`) as HTMLAnchorElement;
  }

  function textOf(app: MountedApp, testId: string): string | null | undefined {
    return app.container.querySelector(`[data-testid="${testId}"]`)?.textContent;
  }
});
