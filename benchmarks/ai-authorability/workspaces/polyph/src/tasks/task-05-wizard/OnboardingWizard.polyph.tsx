import { component, t } from "polyph";
import { submitProfile } from "../../shared/api";
import styles from "./OnboardingWizard.module.css";

export const OnboardingWizard = component("OnboardingWizard", {
  events: { setName: t.string(), next: null, setRole: t.string(), back: null, finish: null },
  initial: "step1",
  ctx: {
    name: "",
    role: "",
    error: null as string | null,
  },
  states: {
    step1: {
      on: {
        setName: {
          assign: (_, env) => ({
            name: String(env.event ?? ""),
            error: null,
          }),
        },
        next: {
          to: "step2",
          guard: (ctx) => ctx.name.trim().length > 0,
          assign: () => ({ error: null }),
        },
      },
    },
    step2: {
      on: {
        setRole: {
          assign: (_, env) => ({
            role: String(env.event ?? ""),
            error: null,
          }),
        },
        back: {
          to: "step1",
          assign: () => ({ error: null }),
        },
        finish: {
          to: "submitting",
          guard: (ctx) => ctx.role.trim().length > 0,
          assign: () => ({ error: null }),
        },
      },
    },
    submitting: {
      invoke: {
        run: submitProfile.from(({ ctx }) => ({
          name: ctx.name.trim(),
          role: ctx.role.trim(),
        })),
        onDone: {
          to: "complete",
          assign: (_, env) => {
            const res = env.event as {
              ok: boolean;
              name: string;
              role: string;
            };
            return {
              name: res.name,
              role: res.role,
              error: null,
            };
          },
        },
        onError: {
          to: "step2",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    complete: {},
  },
  contract: {
    never: [
      (snap) =>
        snap.state === "submitting" &&
        (snap.ctx.name.trim().length === 0 || snap.ctx.role.trim().length === 0),
    ],
  },
  view: (v) => (
    <div class={styles.wizard}>
      {v.state === "step1" ? (
        <>
          <label class={styles.field}>
            Full name
            <input
              class={styles.input}
              type="text"
              aria-label="Full name"
              value={v.ctx.name}
              onInput={(e) => v.send("setName", e.currentTarget.value)}
            />
          </label>
          <div class={styles.actions}>
            <button
              class={styles.primaryBtn}
              type="button"
              disabled={v.ctx.name.trim().length === 0}
              onClick={() => v.send("next")}
            >
              Next
            </button>
          </div>
        </>
      ) : null}

      {v.state === "step2" ? (
        <>
          {v.ctx.error ? (
            <p class={styles.alert} role="alert" aria-label={v.ctx.error}>
              {v.ctx.error}
            </p>
          ) : null}
          <label class={styles.field}>
            Role
            <input
              class={styles.input}
              type="text"
              aria-label="Role"
              value={v.ctx.role}
              onInput={(e) => v.send("setRole", e.currentTarget.value)}
            />
          </label>
          <div class={styles.actions}>
            <button
              class={styles.secondaryBtn}
              type="button"
              onClick={() => v.send("back")}
            >
              Back
            </button>
            <button
              class={styles.primaryBtn}
              type="button"
              disabled={v.ctx.role.trim().length === 0}
              onClick={() => v.send("finish")}
            >
              Finish
            </button>
          </div>
        </>
      ) : null}

      {v.state === "submitting" ? (
        <p class={styles.status} role="status" aria-label="Submitting...">
          Submitting...
        </p>
      ) : null}

      {v.state === "complete" ? (
        <p class={styles.welcome}>
          {`Welcome, ${v.ctx.name} (${v.ctx.role})!`}
        </p>
      ) : null}
    </div>
  ),
  examples: [
    {
      name: "completes two-step onboarding wizard",
      mocks: new Map([
        [submitProfile, { ok: true, name: "Ada", role: "Engineer" }],
      ]),
      steps: [
        { input: { role: "textbox", name: "Full name" }, value: "Ada" },
        { click: { role: "button", name: "Next" } },
        { input: { role: "textbox", name: "Role" }, value: "Engineer" },
        { click: { role: "button", name: "Finish" } },
      ],
      expect: {
        state: "complete",
        ctx: { name: "Ada", role: "Engineer", error: null },
      },
    },
    {
      name: "preserves name and role when going back from step 2",
      steps: [
        { input: { role: "textbox", name: "Full name" }, value: "Ada" },
        { click: { role: "button", name: "Next" } },
        { input: { role: "textbox", name: "Role" }, value: "Engineer" },
        { click: { role: "button", name: "Back" } },
      ],
      expect: {
        state: "step1",
        ctx: { name: "Ada", role: "Engineer" },
      },
    },
    {
      name: "returns to step 2 with alert when submitProfile fails",
      mocks: new Map([
        [
          submitProfile,
          () => {
            throw new Error("Failed to save profile");
          },
        ],
      ]),
      steps: [
        { input: { role: "textbox", name: "Full name" }, value: "Ada" },
        { click: { role: "button", name: "Next" } },
        { input: { role: "textbox", name: "Role" }, value: "Engineer" },
        { click: { role: "button", name: "Finish" } },
      ],
      expect: {
        state: "step2",
        ctx: { name: "Ada", role: "Engineer", error: "Failed to save profile" },
        a11y: [{ role: "alert", name: "Failed to save profile" }],
      },
    },
  ],
});
