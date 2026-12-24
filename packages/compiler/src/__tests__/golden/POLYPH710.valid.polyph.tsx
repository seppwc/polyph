import { store, t } from "polyph";

export const SessionStore = store("Session", {
  initial: "guest",
  ctx: { userId: null as string | null, token: null as string | null },
  persist: ["token"],
  events: {
    login: t.object({ userId: t.string(), token: t.string() }),
    logout: null,
  },
  states: {
    guest: {
      on: {
        login: {
          to: "authenticated",
          assign: (_, env) => ({
            userId: env.event.userId,
            token: env.event.token,
          }),
        },
      },
    },
    authenticated: {
      on: {
        logout: {
          to: "guest",
          assign: () => ({ userId: null, token: null }),
        },
      },
    },
  },
});
