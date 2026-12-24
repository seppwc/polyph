import { Boundary, component, Link, t } from "polyph";
import { getHabit } from "./habits.api";
import { appRoutes } from "../../app/routes";
import { sharedStyles } from "../../app/styles";
import { HabitEditForm } from "./HabitEditForm.polyph";

export const HabitDetailPage = component("HabitDetailPage", {
  props: {
    id: t.string(),
  },
  queries: {
    habit: getHabit.from(({ props }) => ({ id: props.id })),
  },
  events: {
    retry: null,
  },
  initial: "loading",
  states: {
    loading: {
      invoke: {
        run: getHabit.from(({ props }) => ({ id: props.id })),
        onDone: { to: "ready" },
        onError: { to: "error" },
      },
    },
    ready: {},
    error: {
      on: {
        retry: { to: "loading" },
      },
    },
  },
  view: ({ queries, send }) => (
    <main
      class={`${sharedStyles.pageContainer} ${sharedStyles.pageContainerNarrow}`}
    >
      <Boundary
        fallback={(err, reset) => (
          <div>
            <p class={sharedStyles.alert} role="alert" aria-label={err.message}>
              {err.message}
            </p>
            <button
              class={`${sharedStyles.button} ${sharedStyles.buttonPrimary}`}
              type="button"
              onClick={reset}
            >
              Reset
            </button>
          </div>
        )}
      >
        {queries.habit.match({
          loading: () => (
            <p
              class={sharedStyles.statusText}
              role="status"
              aria-label="Loading habit..."
            >
              Loading habit...
            </p>
          ),
          error: (err) => (
            <div>
              <p
                class={sharedStyles.alert}
                role="alert"
                aria-label={err.message}
              >
                {err.message}
              </p>
              <div class={sharedStyles.formActions}>
                <button
                  class={`${sharedStyles.button} ${sharedStyles.buttonPrimary}`}
                  type="button"
                  onClick={() => send("retry")}
                >
                  Retry
                </button>
                <Link class={sharedStyles.button} to={appRoutes.habits()}>
                  Back to habits
                </Link>
              </div>
            </div>
          ),
          ready: (item) => <HabitEditForm habit={item} />,
        })}
      </Boundary>
    </main>
  ),
  examples: [
    {
      name: "shows loading state while fetching habit",
      props: { id: "1" },
      mocks: new Map([[getHabit, () => new Promise(() => {})]]),
      expect: {
        state: "loading",
        a11y: [{ role: "status", name: "Loading habit...", exists: true }],
      },
    },
    {
      name: "renders HabitEditForm when habit loads",
      props: { id: "1" },
      mocks: new Map([
        [
          getHabit,
          {
            id: "1",
            name: "Morning walk",
            cadence: "daily",
            streak: 5,
            completedToday: true,
            notes: "Park loop",
          },
        ],
      ]),
      expect: {
        state: "ready",
        a11y: [
          { role: "heading", name: "Edit Habit", level: 1 },
          { role: "button", name: "Save habit" },
        ],
      },
    },
    {
      name: "renders error alert and retry button when getHabit fails",
      props: { id: "missing" },
      mocks: new Map([
        [
          getHabit,
          () => {
            throw new Error("Habit not found");
          },
        ],
      ]),
      expect: {
        state: "error",
        a11y: [
          { role: "alert", name: "Habit not found" },
          { role: "button", name: "Retry" },
        ],
      },
    },
  ],
});
