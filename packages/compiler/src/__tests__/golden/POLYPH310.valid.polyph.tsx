import { Link, component, route, routes, t } from "polyph";

const HomePage = component("HomePage", {
  view: () => (
    <div>
      <Link to={appRoutes.profile({ userId: "ada" })}>Profile</Link>
    </div>
  ),
});

const ProfilePage = component("ProfilePage", {
  props: { userId: t.string() },
  initial: "idle",
  ctx: {},
  states: {
    idle: {
      redirect: () => appRoutes.home(),
    },
  },
  view: ({ props }) => <span>{props.userId}</span>,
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
