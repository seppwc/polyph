import { describe, expect, it } from "vitest";
import { t } from "@polyph/schema";
import {
  createMemoryHistory,
  createRouter,
  isRouteRef,
  route,
  routes,
} from "../index";

const HomePage = () => "home";
const UsersLayout = () => "users-layout";
const UserProfile = () => "user-profile";
const TodoDetail = () => "todo-detail";
const LoginPage = () => "login";
const NotFoundPage = () => "not-found";

describe("@polyph/router", () => {
  describe("route definitions and helpers", () => {
    it("creates a branded RouteRef with default search params", () => {
      const appRoutes = routes({
        home: route("/", {
          search: t.object({ q: t.default(t.string(), "") }),
          component: HomePage,
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const homeRef = appRoutes.home();

      expect(isRouteRef(homeRef)).toBe(true);
      expect(homeRef.name).toBe("home");
      expect(homeRef.pathname).toBe("/");
      expect(homeRef.search).toEqual({ q: "" });
    });

    it("formats path params and merges partial search overrides with defaults", () => {
      const appRoutes = routes({
        detail: route("/todos/:id", {
          params: t.object({ id: t.string() }),
          search: t.object({
            tab: t.default(t.string(), "overview"),
            page: t.default(t.int(), 1),
          }),
          component: TodoDetail,
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const detailRef = appRoutes.detail({ id: "42", search: { page: 3 } });

      expect(detailRef.name).toBe("detail");
      expect(detailRef.pathname).toBe("/todos/42");
      expect(detailRef.params).toEqual({ id: "42" });
      expect(detailRef.search).toEqual({ tab: "overview", page: 3 });
      expect(detailRef.path).toBe("/todos/42?tab=overview&page=3");
    });

    it("formats nested child route paths using parent and child segments", () => {
      const appRoutes = routes({
        users: route("/users", {
          component: UsersLayout,
          children: {
            profile: route("/:userId", {
              params: t.object({ userId: t.string() }),
              component: UserProfile,
            }),
          },
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const profileRef = appRoutes.users.profile({ userId: "ada" });

      expect(profileRef.pathname).toBe("/users/ada");
      expect(profileRef.name).toBe("users.profile");
    });

    it("throws when route() is called with an empty path", () => {
      expect(() => route("", { component: HomePage })).toThrow(
        "route(path, config) requires a non-empty path string.",
      );
    });

    it("throws POLYPH730 when routes() is missing the notFound route", () => {
      const tableWithoutNotFound = {
        home: route("/", { component: HomePage }),
      } as unknown as Parameters<typeof routes>[0];

      expect(() => routes(tableWithoutNotFound)).toThrow(/POLYPH730/);
    });
  });

  describe("route matching and precedence", () => {
    it("matches nested child routes and builds parent + child ancestry", () => {
      const appRoutes = routes({
        users: route("/users", {
          component: UsersLayout,
          children: {
            profile: route("/:userId", {
              params: t.object({ userId: t.string() }),
              component: UserProfile,
            }),
          },
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const router = createRouter(appRoutes, { initialPath: "/users/ada" });

      expect(router.current.isNotFound).toBe(false);
      expect(router.current.name).toBe("users.profile");
      expect(router.current.params).toEqual({ userId: "ada" });
      expect(router.current.matched.map((m) => m.name)).toEqual([
        "users",
        "users.profile",
      ]);
    });

    it("matches notFound when no route pattern matches the URL", () => {
      const appRoutes = routes({
        home: route("/", { component: HomePage }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const router = createRouter(appRoutes, { initialPath: "/unknown/path" });

      expect(router.current.isNotFound).toBe(true);
      expect(router.current.name).toBe("notFound");
      expect(router.store.state).toBe("notFound");
    });

    it("matches notFound when path param schema validation fails", () => {
      const appRoutes = routes({
        todo: route("/todos/:id", {
          params: t.object({ id: t.int() }),
          component: TodoDetail,
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const router = createRouter(appRoutes, {
        initialPath: "/todos/not-an-int",
      });

      expect(router.current.isNotFound).toBe(true);
      expect(router.current.name).toBe("notFound");
      expect(router.store.state).toBe("notFound");
    });

    it("transitions from notFound back to ready when navigating to a valid route", () => {
      const appRoutes = routes({
        todo: route("/todos/:id", {
          params: t.object({ id: t.int() }),
          component: TodoDetail,
        }),
        notFound: route("*", { component: NotFoundPage }),
      });
      const router = createRouter(appRoutes, {
        initialPath: "/todos/not-an-int",
      });

      router.navigate(appRoutes.todo({ id: 7 }));

      expect(router.current.isNotFound).toBe(false);
      expect(router.current.params).toEqual({ id: 7 });
      expect(router.store.state).toBe("ready");
    });

    it("prefers static segments over dynamic param segments", () => {
      const appRoutes = routes({
        userById: route("/users/:id", {
          params: t.object({ id: t.string() }),
          component: UserProfile,
        }),
        newUser: route("/users/new", {
          component: UsersLayout,
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const router = createRouter(appRoutes, { initialPath: "/users/new" });

      expect(router.current.name).toBe("newUser");
    });

    it("breaks equal-score route ties in favor of greater nesting depth", () => {
      const appRoutes = routes({
        flatSettings: route("/users/settings", {
          component: HomePage,
        }),
        users: route("/users", {
          component: UsersLayout,
          children: {
            settings: route("/settings", {
              component: UserProfile,
            }),
          },
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const router = createRouter(appRoutes, { initialPath: "/users/settings" });

      expect(router.current.name).toBe("users.settings");
    });
  });

  describe("route guards and redirects", () => {
    it("redirects initial navigation when a guard returns another RouteRef", () => {
      const session = { state: "guest" };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const appRoutes: any = routes({
        secret: route("/secret", {
          component: TodoDetail,
          guard: ({ stores }: { stores: { session: { state: string } } }) =>
            stores.session.state === "authenticated" ? true : appRoutes.login(),
        }),
        login: route("/login", { component: LoginPage }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const router = createRouter(appRoutes, {
        initialPath: "/secret",
        stores: { session },
      });

      expect(router.current.name).toBe("login");
      expect(router.current.pathname).toBe("/login");
    });

    it("redirects via the guard context redirect(routeName, params?) helper", () => {
      const session = { state: "guest" };
      const appRoutes = routes({
        secret: route("/secret", {
          component: TodoDetail,
          guard: ({ stores, redirect }) =>
            stores.session.state === "authenticated"
              ? true
              : redirect("detail", { id: "42" }),
        }),
        detail: route("/todos/:id", {
          params: t.object({ id: t.string() }),
          component: TodoDetail,
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const router = createRouter(appRoutes, {
        initialPath: "/secret",
        stores: { session },
      });

      expect(router.current.name).toBe("detail");
      expect(router.current.pathname).toBe("/todos/42");
    });

    it("throws POLYPH310 when guard redirect() references an unknown route", () => {
      const appRoutes = routes({
        secret: route("/secret", {
          component: TodoDetail,
          guard: ({ redirect }) => redirect("missing"),
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      expect(() =>
        createRouter(appRoutes, {
          initialPath: "/secret",
        }),
      ).toThrow(/POLYPH310/);
    });

    it("allows navigation when a guard returns true after store state changes", () => {
      const session = { state: "guest" };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const appRoutes: any = routes({
        secret: route("/secret", {
          component: TodoDetail,
          guard: ({ stores }: { stores: { session: { state: string } } }) =>
            stores.session.state === "authenticated" ? true : appRoutes.login(),
        }),
        login: route("/login", { component: LoginPage }),
        notFound: route("*", { component: NotFoundPage }),
      });
      const router = createRouter(appRoutes, {
        initialPath: "/secret",
        stores: { session },
      });

      session.state = "authenticated";
      router.navigate(appRoutes.secret());

      expect(router.current.name).toBe("secret");
      expect(router.current.pathname).toBe("/secret");
    });

    it("reads stores from a factory function when evaluating guards", () => {
      let authenticated = false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const appRoutes: any = routes({
        secret: route("/secret", {
          component: TodoDetail,
          guard: ({ stores }: { stores: { session: { authenticated: boolean } } }) =>
            stores.session.authenticated ? true : appRoutes.login(),
        }),
        login: route("/login", { component: LoginPage }),
        notFound: route("*", { component: NotFoundPage }),
      });
      const router = createRouter(appRoutes, {
        initialPath: "/login",
        stores: () => ({ session: { authenticated } }),
      });

      authenticated = true;
      router.navigate(appRoutes.secret());

      expect(router.current.name).toBe("secret");
    });

    it("falls back to notFound when a guard returns false on initial load", () => {
      const appRoutes = routes({
        blocked: route("/blocked", {
          component: TodoDetail,
          guard: () => false,
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const router = createRouter(appRoutes, { initialPath: "/blocked" });

      expect(router.current.isNotFound).toBe(true);
      expect(router.current.name).toBe("notFound");
    });

    it("keeps the current route and history when a guard returns false on navigate()", () => {
      const appRoutes = routes({
        home: route("/", { component: HomePage }),
        blocked: route("/blocked", {
          component: TodoDetail,
          guard: () => false,
        }),
        notFound: route("*", { component: NotFoundPage }),
      });
      const history = createMemoryHistory("/");
      const router = createRouter(appRoutes, { history });

      const result = router.navigate(appRoutes.blocked());

      expect(result.name).toBe("home");
      expect(router.current.name).toBe("home");
      expect(history.location).toBe("/");
    });

    it("evaluates parent guards before child guards", () => {
      const order: string[] = [];
      const appRoutes = routes({
        users: route("/users", {
          component: UsersLayout,
          guard: () => {
            order.push("parent");
            return false;
          },
          children: {
            profile: route("/:id", {
              params: t.object({ id: t.string() }),
              component: UserProfile,
              guard: () => {
                order.push("child");
                return true;
              },
            }),
          },
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      createRouter(appRoutes, { initialPath: "/users/ada" });

      expect(order).toEqual(["parent"]);
    });

    it("detects cyclic runtime guard redirect loops (POLYPH720)", () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const appRoutes: any = routes({
        a: route("/a", {
          component: HomePage,
          guard: () => appRoutes.b(),
        }),
        b: route("/b", {
          component: LoginPage,
          guard: () => appRoutes.a(),
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      expect(() =>
        createRouter(appRoutes, { initialPath: "/a" }),
      ).toThrow(/POLYPH720/);
    });

    it("throws POLYPH720 when non-repeating guard redirects exceed 10 hops", () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const appRoutes: any = routes({
        step: route("/step/:n", {
          params: t.object({ n: t.int() }),
          component: HomePage,
          guard: ({ params }: { params: { n: number } }) =>
            appRoutes.step({ n: params.n + 1 }),
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      expect(() =>
        createRouter(appRoutes, { initialPath: "/step/0" }),
      ).toThrow(/POLYPH720/);
    });
  });

  describe("router lifecycle, store, and navigation", () => {
    it("initializes store state, snapshot(), and initial trace entry", () => {
      const appRoutes = routes({
        home: route("/", { component: HomePage }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const router = createRouter(appRoutes, { initialPath: "/" });

      expect(router.store.name).toBe("router");
      expect(router.store.state).toBe("ready");
      expect(router.store.ctx.name).toBe("home");
      expect(router.snapshot()).toEqual(router.store.snapshot());
      expect(router.snapshot().state).toBe("ready");
      expect(router.snapshot().ctx.name).toBe("home");
      expect(router.store.trace()).toHaveLength(1);
      expect(router.store.trace()[0]?.type).toBe("init");
    });

    it("normalizes initial history location when defaults append search params", () => {
      const appRoutes = routes({
        home: route("/", {
          search: t.object({ q: t.default(t.string(), "all") }),
          component: HomePage,
        }),
        notFound: route("*", { component: NotFoundPage }),
      });
      const history = createMemoryHistory("/");

      createRouter(appRoutes, { history });

      expect(history.location).toBe("/?q=all");
    });

    it("navigates via nav.go() and records a transition in trace()", () => {
      const appRoutes = routes({
        home: route("/", { component: HomePage }),
        login: route("/login", { component: LoginPage }),
        notFound: route("*", { component: NotFoundPage }),
      });
      const router = createRouter(appRoutes, { initialPath: "/" });

      router.nav.go(appRoutes.login());

      expect(router.store.ctx.name).toBe("login");
      expect(router.store.ctx.path).toBe("/login");
      expect(router.store.trace()).toHaveLength(2);
      expect(router.store.trace()[1]?.type).toBe("transition");
    });

    it.each([
      {
        label: "nav.go",
        invoke: (router: ReturnType<typeof createRouter>) =>
          router.nav.go("/login"),
      },
      {
        label: "router.navigate",
        invoke: (router: ReturnType<typeof createRouter>) =>
          router.navigate("/login" as unknown as Parameters<typeof router.navigate>[0]),
      },
      {
        label: "router.store.send",
        invoke: (router: ReturnType<typeof createRouter>) =>
          router.store.send("navigate", "/login"),
      },
    ])("throws POLYPH310 when $label receives a raw string", ({ invoke }) => {
      const appRoutes = routes({
        home: route("/", { component: HomePage }),
        login: route("/login", { component: LoginPage }),
        notFound: route("*", { component: NotFoundPage }),
      });
      const router = createRouter(appRoutes, { initialPath: "/" });

      expect(() => invoke(router)).toThrow(/POLYPH310/);
    });

    it("replaces the current history entry with router.replace()", () => {
      const appRoutes = routes({
        home: route("/", { component: HomePage }),
        login: route("/login", { component: LoginPage }),
        secret: route("/secret", { component: TodoDetail }),
        notFound: route("*", { component: NotFoundPage }),
      });
      const history = createMemoryHistory("/");
      const router = createRouter(appRoutes, { history });

      router.navigate(appRoutes.login());
      router.replace(appRoutes.secret());
      router.back();

      expect(router.current.name).toBe("home");
    });

    it.each([
      { outcome: "redirects", result: "login", expectedPath: "/login" },
      { outcome: "blocks", result: false, expectedPath: "/" },
    ] as const)(
      "keeps the URL and match in sync when a guard $outcome Back",
      ({ result, expectedPath }) => {
        let signedIn = true;
        const appRoutes = routes({
          home: route("/", { component: HomePage }),
          login: route("/login", { component: LoginPage }),
          secret: route("/secret", {
            component: TodoDetail,
            guard: ({ redirect }) =>
              signedIn || (result === "login" ? redirect("login") : result),
          }),
          notFound: route("*", { component: NotFoundPage }),
        });
        const history = createMemoryHistory("/secret");
        const router = createRouter(appRoutes, { history });
        router.navigate(appRoutes.home());

        signedIn = false;
        router.back();

        expect(router.current.path).toBe(expectedPath);
        expect(history.location).toBe(expectedPath);
      },
    );

    it("throws when a guard returns a promise", () => {
      const appRoutes = routes({
        secret: route("/secret", {
          component: TodoDetail,
          guard: (async () => false) as unknown as () => boolean,
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      expect(() => createRouter(appRoutes, { initialPath: "/secret" })).toThrow(
        'Guard for route "secret" returned a Promise',
      );
    });

    it("falls back to notFound for a malformed percent-encoded param", () => {
      const appRoutes = routes({
        item: route("/item/:id", {
          params: t.object({ id: t.string() }),
          component: TodoDetail,
        }),
        notFound: route("*", { component: NotFoundPage }),
      });

      const router = createRouter(appRoutes, { initialPath: "/item/%E0%A4%A" });

      expect(router.current.name).toBe("notFound");
    });

    it.each([[[]], [["a"]], [["a,b", "c"]]])(
      "round-trips the array search param %j",
      (tags) => {
        const appRoutes = routes({
          list: route("/list", {
            search: t.object({ tags: t.array(t.string()) }),
            component: TodoDetail,
          }),
          notFound: route("*", { component: NotFoundPage }),
        });
        const { path } = appRoutes.list({ search: { tags } });

        const router = createRouter(appRoutes, { initialPath: path });

        expect(router.current.search).toEqual({ tags });
      },
    );

    it("restores the previous route on router.back()", () => {
      const appRoutes = routes({
        home: route("/", { component: HomePage }),
        login: route("/login", { component: LoginPage }),
        notFound: route("*", { component: NotFoundPage }),
      });
      const router = createRouter(appRoutes, { initialPath: "/" });

      router.navigate(appRoutes.login());
      router.back();

      expect(router.current.name).toBe("home");
    });

    it("notifies router.subscribe() listeners and stops after unsubscribe", () => {
      const appRoutes = routes({
        home: route("/", { component: HomePage }),
        login: route("/login", { component: LoginPage }),
        notFound: route("*", { component: NotFoundPage }),
      });
      const router = createRouter(appRoutes, { initialPath: "/" });
      const seen: string[] = [];
      const unsubscribe = router.subscribe((match) => seen.push(match.name));

      router.navigate(appRoutes.login());
      unsubscribe();
      router.navigate(appRoutes.home());

      expect(seen).toEqual(["login"]);
    });

    it("stops navigation and history listening after router.destroy()", () => {
      const appRoutes = routes({
        home: route("/", { component: HomePage }),
        login: route("/login", { component: LoginPage }),
        notFound: route("*", { component: NotFoundPage }),
      });
      const history = createMemoryHistory("/");
      const router = createRouter(appRoutes, { history });
      router.navigate(appRoutes.login());

      router.destroy();
      router.navigate(appRoutes.home());
      history.back();

      expect(router.current.name).toBe("login");
      expect(router.store.can("navigate")).toBe(false);
    });
  });
});
