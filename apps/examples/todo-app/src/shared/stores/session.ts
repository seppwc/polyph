import { store } from "polyph";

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
    states: {
      guest: {
        on: {
          login: {
            to: "authenticated",
            assign: (_, env) => {
              const payload = env.event as {
                userId?: string;
                email?: string;
                token?: string;
              };
              return {
                userId: payload?.userId ?? null,
                email: payload?.email ?? null,
                token: payload?.token ?? null,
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
