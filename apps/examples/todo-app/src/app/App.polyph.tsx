import { component, createRouter, Router } from "polyph";
import { appRoutes } from "./routes";
import { createSessionStore, SessionStore } from "../shared/stores/session";

export const App = component("App", {
  stores: { session: SessionStore },
  view: ({ stores }) => {
    const router = createRouter(appRoutes, {
      stores: () => ({ session: stores.session.snapshot() }),
    });
    return <Router router={router} />;
  },
  examples: [
    {
      name: "mounts router and redirects guest user to login page",
      stores: [createSessionStore()],
      expect: {
        state: null,
        a11y: [{ role: "heading", name: "Sign In", level: 1 }],
      },
    },
  ],
});
