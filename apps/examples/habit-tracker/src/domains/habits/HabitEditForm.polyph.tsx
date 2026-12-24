import { component, Link, t } from "polyph";
import { HabitSchema, updateHabit } from "./habits.api";
import { appRoutes } from "../../app/routes";
import { sharedStyles } from "../../app/styles";

export const HabitEditForm = component("HabitEditForm", {
  props: {
    habit: HabitSchema,
    onSaved: t.event(HabitSchema),
  },
  events: {
    setName: t.string(),
    setCadence: t.string(),
    setNotes: t.string(),
    submit: null,
  },
  initial: "editing",
  ctx: (props) => ({
    name: props.habit.name,
    cadence: props.habit.cadence,
    notes: props.habit.notes,
    error: null as string | null,
  }),
  states: {
    editing: {
      on: {
        setName: {
          assign: (_, env) => ({
            name: env.event,
            error: null,
          }),
        },
        setCadence: {
          assign: (_, env) => ({
            cadence: env.event === "weekly" ? "weekly" : "daily",
            error: null,
          }),
        },
        setNotes: {
          assign: (_, env) => ({
            notes: env.event,
            error: null,
          }),
        },
        submit: {
          to: "saving",
          guard: (ctx) => ctx.name.trim().length > 0,
          assign: () => ({ error: null }),
        },
      },
    },
    saving: {
      invoke: {
        run: updateHabit.from(({ ctx, props }) => ({
          id: props.habit.id,
          name: ctx.name.trim(),
          cadence: ctx.cadence,
          notes: ctx.notes,
        })),
        onDone: {
          to: "saved",
          assign: (_, env) => {
            const updated = env.event as {
              name: string;
              cadence: string;
              notes: string;
            };
            return {
              name: updated.name,
              cadence: updated.cadence,
              notes: updated.notes,
              error: null,
            };
          },
        },
        onError: {
          to: "editing",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    saved: {
      enter: (_, env) => {
        const updated = env.event as {
          id: string;
          name: string;
          cadence: string;
          streak: number;
          completedToday: boolean;
          notes: string;
        };
        if (updated) {
          env.props.onSaved?.(updated);
        }
      },
      redirect: () => appRoutes.habits(),
    },
  },
  contract: {
    never: [
      (snap) => snap.state === "saving" && snap.ctx.error !== null,
      (snap) =>
        snap.state === "saving" &&
        String(snap.ctx.name ?? "").trim().length === 0,
    ],
  },
  view: (v) => {
    const { ctx, props, send } = v;
    return (
      <section>
        <h1 class={sharedStyles.heading}>Edit Habit</h1>
        <p class={sharedStyles.subheading}>
          Current streak: {props.habit.streak} days
        </p>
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
            Habit name
            <input
              class={sharedStyles.input}
              type="text"
              aria-label="Habit name"
              value={ctx.name}
              onInput={(e) => send("setName", e.currentTarget.value)}
            />
          </label>
          <label class={sharedStyles.field}>
            Cadence
            <select
              class={sharedStyles.input}
              aria-label="Cadence"
              value={ctx.cadence}
              onChange={(e) => send("setCadence", e.currentTarget.value)}
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </label>
          <label class={sharedStyles.field}>
            Notes
            <input
              class={sharedStyles.input}
              type="text"
              aria-label="Notes"
              value={ctx.notes}
              onInput={(e) => send("setNotes", e.currentTarget.value)}
            />
          </label>
          <div class={sharedStyles.formActions}>
            <button
              class={`${sharedStyles.button} ${sharedStyles.buttonPrimary}`}
              type="submit"
              disabled={v.state === "saving"}
            >
              {v.state === "saving" ? "Saving..." : "Save habit"}
            </button>
            <Link class={sharedStyles.button} to={appRoutes.habits()}>
              Back to habits
            </Link>
          </div>
        </form>
      </section>
    );
  },
  examples: [
    {
      name: "prefills form and saves updated habit",
      props: {
        habit: {
          id: "1",
          name: "Morning walk",
          cadence: "daily",
          streak: 5,
          completedToday: true,
          notes: "Around the park",
        },
      },
      mocks: new Map([
        [
          updateHabit,
          {
            id: "1",
            name: "Evening walk",
            cadence: "weekly",
            streak: 5,
            completedToday: true,
            notes: "Updated note",
          },
        ],
      ]),
      steps: [
        { input: { role: "textbox", name: "Habit name" }, value: "Evening walk" },
        { send: "setCadence", payload: "weekly" },
        { input: { role: "textbox", name: "Notes" }, value: "Updated note" },
        { click: { role: "button", name: "Save habit" } },
      ],
      expect: {
        state: "saved",
        ctx: {
          name: "Evening walk",
          cadence: "weekly",
          notes: "Updated note",
          error: null,
        },
        a11y: [{ role: "heading", name: "Edit Habit", level: 1 }],
      },
    },
    {
      name: "shows error alert when updateHabit fails",
      props: {
        habit: {
          id: "1",
          name: "Morning walk",
          cadence: "daily",
          streak: 5,
          completedToday: true,
          notes: "",
        },
      },
      mocks: new Map([
        [
          updateHabit,
          () => {
            throw new Error("Save failed");
          },
        ],
      ]),
      steps: [{ click: { role: "button", name: "Save habit" } }],
      expect: {
        state: "editing",
        ctx: { error: "Save failed" },
        a11y: [{ role: "alert", name: "Save failed" }],
      },
    },
  ],
});
