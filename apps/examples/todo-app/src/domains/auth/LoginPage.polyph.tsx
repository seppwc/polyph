import { component, mock, type RedirectTarget } from "polyph";
import { CredentialsSchema, loginUser } from "../todos/todos.api";
import { appRoutes } from "../../app/routes";
import { createSessionStore, SessionStore } from "../../shared/stores/session";
import { sharedStyles } from "../../app/styles";
import { PolyphLogo } from "../../shared/components/PolyphLogo.polyph";

export const LoginPage = component("LoginPage", {
  stores: { session: SessionStore },
  events: { signIn: CredentialsSchema },
  form: { submit: "signIn" },
  initial: "editing",
  ctx: {
    credentials: { email: "", password: "" },
    error: null as string | null,
  },
  states: {
    editing: {
      on: {
        signIn: {
          to: "submitting",
          assign: (_, { event }) => ({ credentials: event, error: null }),
        },
      },
    },
    submitting: {
      invoke: {
        run: loginUser.from(({ ctx }) => ctx.credentials),
        onDone: {
          to: "authenticated",
          effect: (_, { event, stores }) => stores.session.send("login", event),
        },
        onError: {
          to: "editing",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    authenticated: {
      redirect: (): RedirectTarget => appRoutes.todos(),
    },
  },
  contract: {
    never: [(snap) => snap.state === "submitting" && snap.ctx.error !== null],
  },
  view: ({ ctx, form, state }) => (
    <main
      class={`${sharedStyles.pageContainer} ${sharedStyles.pageContainerNarrow}`}
    >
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
      <form class={sharedStyles.stackForm} {...form.props}>
        <label class={sharedStyles.field}>
          Email
          <input
            class={sharedStyles.input}
            type="email"
            aria-label="Email"
            placeholder="ada@example.com"
            {...form.field("email")}
          />
        </label>
        <p class={sharedStyles.alert} {...form.errorProps("email")} />
        <label class={sharedStyles.field}>
          Password
          <input
            class={sharedStyles.input}
            type="password"
            aria-label="Password"
            placeholder="At least 4 characters"
            {...form.field("password")}
          />
        </label>
        <p class={sharedStyles.alert} {...form.errorProps("password")} />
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
      mocks: [
        mock(loginUser, {
          userId: "user-1",
          email: "ada@example.com",
          token: "tok-123",
        }),
      ],
      steps: [
        { input: { role: "textbox", name: "Email" }, value: "ada@example.com" },
        { input: { name: "Password" }, value: "secret123" },
        { click: { role: "button", name: "Sign in" } },
      ],
      expect: {
        state: "authenticated",
        ctx: { error: null },
        a11y: [{ role: "heading", name: "Sign In", level: 1 }],
      },
    },
    {
      name: "shows error alert when login fails",
      stores: [createSessionStore()],
      mocks: [mock.error(loginUser, "Invalid email or password")],
      steps: [
        { input: { role: "textbox", name: "Email" }, value: "ada@example.com" },
        { input: { name: "Password" }, value: "wrong-password" },
        { click: { role: "button", name: "Sign in" } },
      ],
      expect: {
        state: "editing",
        ctx: { error: "Invalid email or password" },
        a11y: [{ role: "alert", name: "Invalid email or password" }],
      },
    },
    {
      name: "explains invalid fields and stays on the form",
      stores: [createSessionStore()],
      steps: [
        { input: { role: "textbox", name: "Email" }, value: "ada" },
        { click: { role: "button", name: "Sign in" } },
      ],
      expect: {
        state: "editing",
        a11y: [
          { role: "alert", name: "Enter a valid email address" },
          { role: "alert", name: "Required" },
        ],
      },
    },
  ],
});
