import { component, Link, mock, t } from "polyph";
import {
  HabitChangesSchema,
  HabitSchema,
  updateHabit,
  type HabitChanges,
} from "./habits.api";
import { appRoutes } from "../../app/routes";
import { sharedStyles } from "../../app/styles";

export const HabitEditForm = component("HabitEditForm", {
  props: {
    habit: HabitSchema,
    onSaved: t.event(HabitSchema),
  },
  events: { save: HabitChangesSchema },
  form: {
    submit: "save",
    initial: ({ habit }) => ({
      name: habit.name,
      cadence: habit.cadence,
      notes: habit.notes,
    }),
  },
  initial: "editing",
  ctx: {
    changes: null as HabitChanges | null,
    error: null as string | null,
  },
  states: {
    editing: {
      on: {
        save: {
          to: "saving",
          assign: (_, { event }) => ({ changes: event, error: null }),
        },
      },
    },
    saving: {
      invoke: {
        run: updateHabit.from(({ ctx, props }) => ({
          id: props.habit.id,
          ...ctx.changes!,
        })),
        onDone: {
          to: "saved",
          effect: (_, { event, props }) => props.onSaved?.(event),
        },
        onError: {
          to: "editing",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    saved: {
      redirect: () => appRoutes.habits(),
    },
  },
  contract: {
    never: [
      (snap) => snap.state === "saving" && snap.ctx.error !== null,
      (snap) => snap.state === "saving" && snap.ctx.changes === null,
    ],
  },
  view: ({ ctx, form, props, state }) => {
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
        <form class={sharedStyles.stackForm} {...form.props}>
          <label class={sharedStyles.field}>
            Habit name
            <input
              class={sharedStyles.input}
              type="text"
              aria-label="Habit name"
              {...form.field("name")}
            />
          </label>
          <p class={sharedStyles.alert} {...form.errorProps("name")} />
          <label class={sharedStyles.field}>
            Cadence
            <select
              class={sharedStyles.input}
              aria-label="Cadence"
              {...form.field("cadence")}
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
              {...form.field("notes")}
            />
          </label>
          <div class={sharedStyles.formActions}>
            <button
              class={`${sharedStyles.button} ${sharedStyles.buttonPrimary}`}
              type="submit"
              disabled={state === "saving"}
            >
              {state === "saving" ? "Saving..." : "Save habit"}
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
      mocks: [
        mock(updateHabit, {
          id: "1",
          name: "Evening walk",
          cadence: "weekly",
          streak: 5,
          completedToday: true,
          notes: "Updated note",
        }),
      ],
      steps: [
        {
          input: { role: "textbox", name: "Habit name" },
          value: "Evening walk",
        },
        { input: { role: "combobox", name: "Cadence" }, value: "weekly" },
        { input: { role: "textbox", name: "Notes" }, value: "Updated note" },
        { click: { role: "button", name: "Save habit" } },
      ],
      expect: {
        state: "saved",
        ctx: {
          changes: {
            name: "Evening walk",
            cadence: "weekly",
            notes: "Updated note",
          },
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
      mocks: [mock.error(updateHabit, "Save failed")],
      steps: [{ click: { role: "button", name: "Save habit" } }],
      expect: {
        state: "editing",
        ctx: { error: "Save failed" },
        a11y: [{ role: "alert", name: "Save failed" }],
      },
    },
  ],
});
