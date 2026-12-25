import { store, t } from "polyph";

export interface SessionCtx {
  userId: string | null;
  email: string | null;
  token: string | null;
}

export function createSessionStore() {
  return store("Session", {
    events: {
      login: t.object({
        userId: t.string(),
        email: t.string(),
        token: t.string(),
      }),
      logout: null,
    },
    initial: "guest",
    ctx: {
      userId: null as string | null,
      email: null as string | null,
      token: null as string | null,
    },
    states: {
      guest: {
        on: {
          login: {
            to: "authenticated",
            assign: (_, env) => {
              const payload = env.event as {
                userId: string;
                email: string;
                token: string;
              };
              return {
                userId: payload.userId,
                email: payload.email,
                token: payload.token,
              };
            },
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
