import { store, t } from "polyph";

export interface SessionCtx {
  readonly userId: string | null;
  readonly email: string | null;
  readonly token: string | null;
}

export function createSessionStore() {
  return store("Session", {
    initial: "guest",
    ctx: {
      userId: null as string | null,
      email: null as string | null,
      token: null as string | null,
    },
    persist: ["userId", "email", "token"],
    events: {
      login: t.object({
        userId: t.optional(t.string()),
        email: t.optional(t.string()),
        token: t.optional(t.string()),
      }),
      logout: null,
    },
    states: {
      guest: {
        on: {
          login: {
            to: "authenticated",
            assign: (_, env) => ({
              userId: env.event.userId ?? null,
              email: env.event.email ?? null,
              token: env.event.token ?? null,
            }),
          },
        },
      },
      authenticated: {
        on: {
          logout: {
            to: "guest",
            assign: () => ({
              userId: null,
              email: null,
              token: null,
            }),
          },
        },
      },
    },
  });
}

export const SessionStore = createSessionStore();
