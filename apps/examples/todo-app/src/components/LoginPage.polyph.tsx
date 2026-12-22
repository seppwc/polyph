import { component } from "polyph";
import { loginUser } from "../api/todos";
import { appRoutes } from "../routes";
import { createSessionStore, SessionStore } from "../stores/session";
import { sharedStyles } from "../styles";
import { PolyphLogo } from "./PolyphLogo.polyph";

export const LoginPage = component("LoginPage", {
  uses: { session: SessionStore },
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
          guard: (ctx) => ctx.email.trim().length > 0,
          assign: () => ({ error: null }),
        },
      },
    },
    submitting: {
      invoke: {
        src: (ctx) =>
          loginUser.run({
            email: ctx.email.trim(),
            password: ctx.password,
          }),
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
        env.nav?.go(appRoutes.todos());
      },
    },
  },
  contract: {
    never: [
      (snap) => snap.state === "submitting" && snap.ctx.error !== null,
      (snap) =>
        snap.state === "submitting" &&
        String(snap.ctx.email ?? "").trim().length === 0,
    ],
  },
  view: ({ ctx, state, send }) => (
    <main class={`${sharedStyles.pageContainer} ${sharedStyles.pageContainerNarrow}`}>
      <div class={sharedStyles.brandCenter}>
        <PolyphLogo />
        <h1 class={sharedStyles.heading}>Sign In</h1>
        <p class={sharedStyles.subheading}>
          Sign in to manage your Polyph todos
        </p>
      </div>
      {ctx.error ? (
        <p class={sharedStyles.alert} role="alert" aria-label={ctx.error}>
          {ctx.error}
        </p>
      ) : null}
      <form
        class={sharedStyles.stackForm}
        onSubmit={(e) => {
          e.preventDefault();
          send("submit");
        }}
      >
        <label class={sharedStyles.field}>
          Email
          <input
            class={sharedStyles.input}
            type="email"
            aria-label="Email"
            placeholder="ada@example.com"
            required
            value={ctx.email}
            onInput={(e) => send("setEmail", e.currentTarget.value)}
            onChange={(e) => send("setEmail", e.currentTarget.value)}
          />
        </label>
        <label class={sharedStyles.field}>
          Password
          <input
            class={sharedStyles.input}
            type="password"
            aria-label="Password"
            placeholder="At least 4 characters"
            required
            minLength={4}
            value={ctx.password}
            onInput={(e) => send("setPassword", e.currentTarget.value)}
            onChange={(e) => send("setPassword", e.currentTarget.value)}
          />
        </label>
        <button
          class={`${sharedStyles.button} ${sharedStyles.buttonPrimary}`}
          type="submit"
          disabled={state === "submitting"}
        >
          {state === "submitting" ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </main>
  ),
  examples: [
    {
      name: "signs in with valid credentials and updates session store",
      stores: [createSessionStore()],
      mocks: new Map([
        [
          loginUser,
          {
            userId: "user-1",
            email: "ada@example.com",
            token: "tok-123",
          },
        ],
      ]),
      steps: [
        { input: { role: "textbox", name: "Email" }, value: "ada@example.com" },
        { send: "setPassword", payload: "secret123" },
        { click: { role: "button", name: "Sign in" } },
      ],
      expect: {
        state: "authenticated",
        ctx: { email: "ada@example.com", error: null },
        a11y: [{ role: "heading", name: "Sign In", level: 1 }],
      },
    },
    {
      name: "shows error alert when login fails",
      stores: [createSessionStore()],
      mocks: new Map([
        [
          loginUser,
          () => {
            throw new Error("Invalid email or password");
          },
        ],
      ]),
      steps: [
        { input: { role: "textbox", name: "Email" }, value: "ada@example.com" },
        { send: "setPassword", payload: "wrong" },
        { click: { role: "button", name: "Sign in" } },
      ],
      expect: {
        state: "editing",
        ctx: { error: "Invalid email or password" },
        a11y: [{ role: "alert", name: "Invalid email or password" }],
      },
    },
  ],
});
