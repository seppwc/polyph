import { component, route, routes } from "polyph";

const PageA = component("PageA", {
  view: () => <span>A</span>,
});

const PageB = component("PageB", {
  view: () => <span>B</span>,
});

const NotFoundPage = component("NotFoundPage", {
  view: () => <span>Not Found</span>,
});

export const appRoutes = routes({
  a: route("/a", {
    component: PageA,
    guard: () => appRoutes.b(),
  }),
  b: route("/b", {
    component: PageB,
    guard: () => appRoutes.a(),
  }),
  notFound: route("*", { component: NotFoundPage }),
});
