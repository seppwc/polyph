import { component, route, routes } from "polyph";

const HomePage = component("HomePage", {
  view: () => <span>Home</span>,
});

export const appRoutes = routes({
  home: route("/", { component: HomePage }),
});
