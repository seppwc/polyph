import { describe, expect, it } from "vitest";
import { t } from "@polyph/schema";
import {
  createMemoryHistory,
  createRouter,
  isRouteRef,
  route,
  routes,
} from "./index";

const HomePage = () => "home";
const UsersLayout = () => "users-layout";
const UserProfile = () => "user-profile";
const TodoDetail = () => "todo-detail";
const LoginPage = () => "login";
const NotFoundPage = () => "not-found";

describe("@polyph/router", () => {
  it("generates typed route helpers and validates path & search params with defaults", () => {
    const appRoutes = routes({
      home: route("/", {
        search: t.object({ q: t.default(t.string(), "") }),
        component: HomePage,
      }),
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

    const homeRef = appRoutes.home();
    expect(isRouteRef(homeRef)).toBe(true);
    expect(homeRef.name).toBe("home");
    expect(homeRef.pathname).toBe("/");
    expect(homeRef.search).toEqual({ q: "" });

    const detailRef = appRoutes.detail({ id: "42", search: { page: 3 } });
    expect(detailRef.name).toBe("detail");
    expect(detailRef.pathname).toBe("/todos/42");
    expect(detailRef.params).toEqual({ id: "42" });
    expect(detailRef.search).toEqual({ tab: "overview", page: 3 });
    expect(detailRef.path).toBe("/todos/42?tab=overview&page=3");
  });

  it("supports nested children routes and builds parent + child ancestry", () => {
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

    const router = createRouter(appRoutes, {
      initialPath: "/users/ada",
    });

    expect(router.current.isNotFound).toBe(false);
    expect(router.current.name).toBe("users.profile");
    expect(router.current.params).toEqual({ userId: "ada" });
    expect(router.current.matched.map((m) => m.name)).toEqual([
      "users",
      "users.profile",
    ]);
  });

  it("matches notFound when no route matches or param validation fails", () => {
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

    router.navigate(appRoutes.todo({ id: 7 }));
    expect(router.current.isNotFound).toBe(false);
    expect(router.current.params).toEqual({ id: 7 });
    expect(router.store.state).toBe("ready");
  });

  it("evaluates route guards reading stores and supports redirects", () => {
    const session = { state: "guest" };
    const appRoutes = routes({
      home: route("/", { component: HomePage }),
      secret: route("/secret", {
        component: TodoDetail,
        guard: ({ stores }) =>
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

    session.state = "authenticated";
    router.navigate(appRoutes.secret());
    expect(router.current.name).toBe("secret");
    expect(router.current.pathname).toBe("/secret");
  });

  it("detects runtime guard redirect loops (POLYPH720)", () => {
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

  it("exposes router state as a store with snapshot() and trace() and supports nav.go()", () => {
    const appRoutes = routes({
      home: route("/", { component: HomePage }),
      login: route("/login", { component: LoginPage }),
      notFound: route("*", { component: NotFoundPage }),
    });

    const history = createMemoryHistory("/");
    const router = createRouter(appRoutes, { history });

    expect(router.store.name).toBe("router");
    expect(router.store.state).toBe("ready");
    expect(router.store.ctx.name).toBe("home");
    expect(router.store.trace()).toHaveLength(1);
    expect(router.store.trace()[0]?.type).toBe("init");

    router.nav.go(appRoutes.login());
    expect(router.store.ctx.name).toBe("login");
    expect(router.store.ctx.path).toBe("/login");
    expect(router.store.trace()).toHaveLength(2);
    expect(router.store.trace()[1]?.type).toBe("transition");

    expect(() => router.nav.go("/login")).toThrow(/POLYPH310/);

    router.back();
    expect(router.store.ctx.name).toBe("home");
  });
});
