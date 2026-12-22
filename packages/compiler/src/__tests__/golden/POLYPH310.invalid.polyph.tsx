import { Link, component, route, routes, t } from "polyph";

const HomePage = component("HomePage", {
  view: () => (
    <div>
      <Link to="/users/ada">Raw Link</Link>
      <Link to={appRoutes.profile({ wrong: "ada" })}>Bad Params</Link>
    </div>
  ),
});

const ProfilePage = component("ProfilePage", {
  initial: "idle",
  ctx: {},
  states: {
    idle: {
      enter: (_, env) => {
        env.nav.go("/home");
      },
    },
  },
  view: () => <span>Profile</span>,
});

const NotFoundPage = component("NotFoundPage", {
  view: () => <span>Not Found</span>,
});

export const appRoutes = routes({
  home: route("/", { component: HomePage }),
  profile: route("/users/:userId", {
    params: t.object({ userId: t.string() }),
    component: ProfilePage,
  }),
  notFound: route("*", { component: NotFoundPage }),
});
