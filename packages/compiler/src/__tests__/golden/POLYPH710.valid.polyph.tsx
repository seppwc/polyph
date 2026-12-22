import { store } from "polyph";

export const SessionStore = store("Session", {
  initial: "guest",
  ctx: { userId: null as string | null, token: null as string | null },
  persist: ["token"],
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
