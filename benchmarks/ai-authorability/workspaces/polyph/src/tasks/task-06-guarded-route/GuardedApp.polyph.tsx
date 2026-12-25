import { component, createRouter, route, Router, routes, t, type RedirectTarget } from "polyph";
import { loginUser } from "../../shared/api";
import { createSessionStore, SessionStore } from "../../shared/session";
import styles from "./GuardedApp.module.css";

const LoginView = component("LoginView", {
  stores: { session: SessionStore },
  events: { setEmail: t.string(), setPassword: t.string(), submit: null },
  initial: "editing",
  ctx: {
    email: "",
    password: "",
    error: null as string | null,
  },
  states: {
    editing: {
      on: {
        setEmail: {
          assign: (_, env) => ({
            email: String(env.event ?? ""),
            error: null,
          }),
        },
        setPassword: {
          assign: (_, env) => ({
            password: String(env.event ?? ""),
            error: null,
          }),
        },
        submit: {
          to: "submitting",
          assign: () => ({ error: null }),
        },
      },
    },
    submitting: {
      invoke: {
        run: loginUser.from(({ ctx }) => ({
          email: ctx.email.trim(),
          password: ctx.password,
        })),
        onDone: {
          to: "authenticated",
          assign: () => ({ error: null }),
        },
        onError: {
          to: "editing",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    authenticated: {
      enter: (_, env) => {
        const result = env.event as
          | { userId: string; email: string; token: string }
          | undefined;
        if (result && result.userId) {
          env.stores.session.send("login", result);
        }
      },
      redirect: (): RedirectTarget => appRoutes.dashboard(),
    },
  },
  view: (v) => (
    <main class={styles.page}>
      <h1 class={styles.heading}>Sign in</h1>
      {v.ctx.error ? (
        <p class={styles.alert} role="alert" aria-label={v.ctx.error}>
          {v.ctx.error}
        </p>
      ) : null}
      <form
        class={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          v.send("submit");
        }}
      >
        <label class={styles.field}>
          Email
          <input
            class={styles.input}
            type="email"
            aria-label="Email"
            value={v.ctx.email}
            onInput={(e) => v.send("setEmail", e.currentTarget.value)}
          />
        </label>
        <label class={styles.field}>
          Password
          <input
            class={styles.input}
            type="password"
            aria-label="Password"
            value={v.ctx.password}
            onInput={(e) => v.send("setPassword", e.currentTarget.value)}
          />
        </label>
        <button
          class={styles.primaryBtn}
          type="submit"
          disabled={v.state === "submitting"}
        >
          Sign in
        </button>
      </form>
    </main>
  ),
});

const DashboardView = component("DashboardView", {
  stores: { session: SessionStore },
  events: { logout: null },
  initial: "ready",
  states: {
    ready: {
      on: {
        logout: { to: "loggedOut" },
      },
    },
    loggedOut: {
      enter: (_, env) => {
        env.stores.session.send("logout");
      },
      redirect: (): RedirectTarget => appRoutes.login(),
    },
  },
  view: ({ stores, send }) => (
    <main class={styles.page}>
      <h1 class={styles.heading}>Dashboard</h1>
      <p class={styles.emailText}>
        {stores.session.ctx.email ?? ""}
      </p>
      <button
        class={styles.secondaryBtn}
        type="button"
        onClick={() => send("logout")}
      >
        Log out
      </button>
    </main>
  ),
});

const NotFoundView = component("NotFoundView", {
  view: () => (
    <main class={styles.page}>
      <h1 class={styles.heading}>Page not found</h1>
    </main>
  ),
});

export const appRoutes = routes({
  login: route("/login", {
    component: LoginView,
  }),
  dashboard: route("/dashboard", {
    guard: ({ stores, redirect }) =>
      stores.session.state === "authenticated" ? true : redirect("login"),
    component: DashboardView,
  }),
  home: route("/", {
    guard: ({ stores, redirect }) =>
      stores.session.state === "authenticated"
        ? redirect("dashboard")
        : redirect("login"),
    component: DashboardView,
  }),
  notFound: route("*", {
    component: NotFoundView,
  }),
});

export const GuardedApp = component("GuardedApp", {
  props: {
    initialPath: t.default(t.string(), "/dashboard"),
  },
  stores: { session: SessionStore },
  view: ({ props, stores }) => {
    const router = createRouter(appRoutes, {
      initialPath: props.initialPath,
      stores: () => ({ session: stores.session.snapshot() }),
    });
    return <Router router={router} />;
  },
  examples: [
    {
      name: "redirects guest from /dashboard to /login",
      props: { initialPath: "/dashboard" },
      stores: [createSessionStore()],
      expect: {
        state: null,
        a11y: [{ role: "heading", name: "Sign in", level: 1 }],
      },
    },
    {
      name: "renders not found page for unknown route",
      props: { initialPath: "/unknown" },
      stores: [createSessionStore()],
      expect: {
        state: null,
        a11y: [{ role: "heading", name: "Page not found", level: 1 }],
      },
    },
  ],
});
