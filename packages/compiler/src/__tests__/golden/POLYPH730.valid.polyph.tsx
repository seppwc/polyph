import { component, route, routes } from "polyph";

const HomePage = component("HomePage", {
  view: () => <span>Home</span>,
});

const NotFoundPage = component("NotFoundPage", {
  view: () => <span>Not Found</span>,
});

export const appRoutes = routes({
  home: route("/", { component: HomePage }),
  notFound: route("*", { component: NotFoundPage }),
});
