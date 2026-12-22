import { component, route, routes } from "polyph";

const HomePage = component("HomePage", {
  view: () => <span>Home</span>,
});

const LoginPage = component("LoginPage", {
  view: () => <span>Login</span>,
});

const NotFoundPage = component("NotFoundPage", {
  view: () => <span>Not Found</span>,
});

export const appRoutes = routes({
  home: route("/", {
    component: HomePage,
    guard: ({ stores }) =>
      stores.session.state === "authenticated" ? true : appRoutes.login(),
  }),
  login: route("/login", {
    component: LoginPage,
  }),
  notFound: route("*", { component: NotFoundPage }),
});
