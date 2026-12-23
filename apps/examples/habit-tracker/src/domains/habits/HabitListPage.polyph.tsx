import { component, Each, Link, query, t } from "polyph";
import { defineStyles } from "vaporcss";
import {
  createHabit,
  deleteHabit,
  listHabits,
  toggleHabitCheckIn,
  type Habit,
} from "./habits.api";
import { appRoutes } from "../../app/routes";
import {
  createPreferencesStore,
  PreferencesStore,
} from "../../shared/stores/preferences";
import { sharedStyles } from "../../app/styles";
import { HabitCard } from "./HabitCard.polyph";

const styles = defineStyles({
  headerBar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "1rem",
    marginBottom: "1.5rem",
    paddingBottom: "1.25rem",
    borderBottom: "1px solid #e2e8f0",
  },
  headerMeta: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    fontSize: "0.875rem",
    color: "#64748b",
  },
  filterNav: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "0.75rem",
    marginBottom: "1.25rem",
  },
  filterLinks: {
    display: "flex",
    gap: "0.5rem",
  },
  filterLink: {
    display: "inline-flex",
    alignItems: "center",
    padding: "0.4rem 0.9rem",
    border: "1px solid #e2e8f0",
    borderRadius: "999px",
    fontSize: "0.875rem",
    fontWeight: 600,
    color: "#475569",
    textDecoration: "none",
    backgroundColor: "#f8fafc",
    transition: "background-color 0.15s ease, border-color 0.15s ease",
    "&:hover": {
      backgroundColor: "#f1f5f9",
      borderColor: "#cbd5e1",
    },
  },
  filterLinkActive: {
    borderColor: "#059669",
    backgroundImage: "linear-gradient(135deg, #34d399 0%, #10b981 100%)",
    backgroundColor: "#10b981",
    color: "#064e3b",
    "&:hover": {
      backgroundImage: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
      borderColor: "#047857",
      color: "#ffffff",
    },
  },
  inlineForm: {
    display: "flex",
    gap: "0.625rem",
    marginBottom: "0.875rem",
  },
  cadenceSelect: {
    width: "8.5rem",
    flexShrink: 0,
  },
  inlineFormButton: {
    minWidth: "7rem",
    flexShrink: 0,
  },
  habitList: {
    listStyle: "none",
    margin: "1.25rem 0 0",
    padding: 0,
    borderTop: "1px solid #e2e8f0",
  },
});

export const HabitListPage = component("HabitListPage", {
  props: {
    search: t.default(
      t.object({
        cadence: t.default(t.string(), "all"),
        q: t.default(t.string(), ""),
      }),
      { cadence: "all", q: "" },
    ),
  },
  uses: { preferences: PreferencesStore },
  initial: "idle",
  ctx: (props) => ({
    newName: "",
    newCadence: "daily",
    searchDraft: props.search.q,
    pendingHabit: null as Habit | null,
    pendingDeleteId: null as string | null,
    error: null as string | null,
  }),
  states: {
    idle: {
      on: {
        setNewName: {
          assign: (_, env) => ({
            newName: String(env.event ?? ""),
            error: null,
          }),
        },
        setNewCadence: {
          assign: (_, env) => ({
            newCadence: env.event === "weekly" ? "weekly" : "daily",
          }),
        },
        setSearchDraft: {
          assign: (_, env) => ({
            searchDraft: String(env.event ?? ""),
          }),
        },
        applySearch: {
          to: "searching",
        },
        create: {
          to: "creating",
          guard: (ctx) => ctx.newName.trim().length > 0,
          assign: () => ({ error: null }),
        },
        toggle: {
          to: "toggling",
          guard: (_, env) => Boolean(env.event && typeof env.event === "object"),
          assign: (_, env) => ({
            pendingHabit: env.event as Habit,
            error: null,
          }),
        },
        delete: {
          to: "deleting",
          guard: (_, env) =>
            typeof env.event === "string" && env.event.length > 0,
          assign: (_, env) => ({
            pendingDeleteId: String(env.event),
            error: null,
          }),
        },
        toggleHideCompleted: {
          assign: (_, env) => {
            env.stores.preferences.send("toggleHideCompleted");
            return {};
          },
        },
      },
    },
    searching: {
      enter: (ctx, env) => {
        env.nav?.go(
          appRoutes.habits({
            search: {
              cadence: env.props.search.cadence,
              q: ctx.searchDraft.trim(),
            },
          }),
        );
      },
      after: {
        0: { to: "idle" },
      },
    },
    creating: {
      invoke: {
        src: (ctx) =>
          createHabit.run({
            name: ctx.newName.trim(),
            cadence: ctx.newCadence,
          }),
        onDone: {
          to: "idle",
          assign: () => ({ newName: "", error: null }),
        },
        onError: {
          to: "idle",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    toggling: {
      invoke: {
        src: (ctx, env) => {
          const item = ctx.pendingHabit!;
          return toggleHabitCheckIn.run({
            id: item.id,
            completedToday: !item.completedToday,
            cadence: env.props.search.cadence,
            q: env.props.search.q,
          });
        },
        onDone: {
          to: "idle",
          assign: () => ({ pendingHabit: null, error: null }),
        },
        onError: {
          to: "idle",
          assign: (_, env) => ({
            pendingHabit: null,
            error: env.error.message,
          }),
        },
      },
    },
    deleting: {
      invoke: {
        src: (ctx, env) =>
          deleteHabit.run({
            id: ctx.pendingDeleteId!,
            cadence: env.props.search.cadence,
            q: env.props.search.q,
          }),
        onDone: {
          to: "idle",
          assign: () => ({ pendingDeleteId: null, error: null }),
        },
        onError: {
          to: "idle",
          assign: (_, env) => ({
            pendingDeleteId: null,
            error: env.error.message,
          }),
        },
      },
    },
  },
  contract: {
    never: [
      (snap) =>
        snap.state === "creating" &&
        String(snap.ctx.newName ?? "").trim().length === 0,
      (snap) => snap.state === "toggling" && snap.ctx.pendingHabit === null,
      (snap) => snap.state === "deleting" && snap.ctx.pendingDeleteId === null,
    ],
  },
  view: (v) => {
    const { ctx, props, stores, send, on } = v;
    const habits = query(listHabits, {
      cadence: props.search.cadence,
      q: props.search.q,
    });
    const isBusy = () =>
      v.state === "creating" ||
      v.state === "toggling" ||
      v.state === "deleting";

    return (
      <main class={sharedStyles.pageContainer}>
        <header class={styles.headerBar}>
          <div>
            <h1 class={sharedStyles.heading}>Habits</h1>
            <p class={sharedStyles.subheading}>
              Build daily and weekly streaks (
              {Number(stores.preferences.ctx.goalStreak ?? 7)}-day goal)
            </p>
          </div>
          <div class={styles.headerMeta}>
            <button
              class={sharedStyles.button}
              type="button"
              aria-pressed={Boolean(stores.preferences.ctx.hideCompleted)}
              onClick={on("toggleHideCompleted")}
            >
              {stores.preferences.ctx.hideCompleted
                ? "Show completed"
                : "Hide completed"}
            </button>
          </div>
        </header>

        <nav class={styles.filterNav} aria-label="Habit cadence filters">
          <div class={styles.filterLinks}>
            <Link
              class={
                props.search.cadence === "all"
                  ? `${styles.filterLink} ${styles.filterLinkActive}`
                  : styles.filterLink
              }
              to={appRoutes.habits({
                search: { cadence: "all", q: props.search.q },
              })}
            >
              All
            </Link>
            <Link
              class={
                props.search.cadence === "daily"
                  ? `${styles.filterLink} ${styles.filterLinkActive}`
                  : styles.filterLink
              }
              to={appRoutes.habits({
                search: { cadence: "daily", q: props.search.q },
              })}
            >
              Daily
            </Link>
            <Link
              class={
                props.search.cadence === "weekly"
                  ? `${styles.filterLink} ${styles.filterLinkActive}`
                  : styles.filterLink
              }
              to={appRoutes.habits({
                search: { cadence: "weekly", q: props.search.q },
              })}
            >
              Weekly
            </Link>
          </div>
        </nav>

        <form
          class={styles.inlineForm}
          onSubmit={(e) => {
            e.preventDefault();
            send("applySearch");
          }}
        >
          <input
            class={sharedStyles.input}
            type="search"
            aria-label="Search habits"
            placeholder="Search habits"
            value={ctx.searchDraft}
            onInput={(e) => send("setSearchDraft", e.currentTarget.value)}
          />
          <button
            class={`${sharedStyles.button} ${styles.inlineFormButton}`}
            type="submit"
          >
            Search
          </button>
        </form>

        <form
          class={styles.inlineForm}
          onSubmit={(e) => {
            e.preventDefault();
            send("create");
          }}
        >
          <input
            class={sharedStyles.input}
            type="text"
            aria-label="New habit"
            placeholder="Add a new habit..."
            value={ctx.newName}
            onInput={(e) => send("setNewName", e.currentTarget.value)}
          />
          <select
            class={`${sharedStyles.input} ${styles.cadenceSelect}`}
            aria-label="New habit cadence"
            value={ctx.newCadence}
            onChange={(e) => send("setNewCadence", e.currentTarget.value)}
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
          <button
            class={`${sharedStyles.button} ${sharedStyles.buttonPrimary} ${styles.inlineFormButton}`}
            type="submit"
            disabled={isBusy() || ctx.newName.trim().length === 0}
          >
            Add Habit
          </button>
        </form>

        {ctx.error ? (
          <p class={sharedStyles.alert} role="alert" aria-label={ctx.error}>
            {ctx.error}
          </p>
        ) : null}

        {habits.match({
          loading: () => (
            <p
              class={sharedStyles.statusText}
              role="status"
              aria-label="Loading habits..."
            >
              Loading habits...
            </p>
          ),
          error: (err, retry) => (
            <div>
              <p class={sharedStyles.alert} role="alert" aria-label={err.message}>
                {err.message}
              </p>
              <button
                class={`${sharedStyles.button} ${sharedStyles.buttonPrimary}`}
                type="button"
                onClick={retry}
              >
                Retry
              </button>
            </div>
          ),
          ready: (items) => {
            const visibleItems = () =>
              stores.preferences.ctx.hideCompleted
                ? items.filter((item) => !item.completedToday)
                : items;
            return (
              <ul class={styles.habitList}>
                <Each items={visibleItems()} key={(item) => item.id}>
                  {(item) => (
                    <HabitCard
                      habit={item}
                      goalStreak={Number(stores.preferences.ctx.goalStreak ?? 7)}
                      busy={isBusy()}
                      onToggle={(habit) => send("toggle", habit)}
                      onDelete={({ id }) => send("delete", id)}
                    />
                  )}
                </Each>
              </ul>
            );
          },
        })}
      </main>
    );
  },
  examples: [
    {
      name: "shows loading message while fetching habits",
      stores: [createPreferencesStore()],
      mocks: new Map([[listHabits, () => new Promise(() => {})]]),
      expect: {
        state: "idle",
        a11y: [{ role: "status", name: "Loading habits...", exists: true }],
      },
    },
    {
      name: "shows error alert and retry button when listHabits fails",
      stores: [createPreferencesStore()],
      mocks: new Map([
        [
          listHabits,
          () => {
            throw new Error("Network down");
          },
        ],
      ]),
      expect: {
        state: "idle",
        a11y: [
          { role: "alert", name: "Network down" },
          { role: "button", name: "Retry" },
        ],
      },
    },
    {
      name: "renders HabitCard items and creates a new habit",
      stores: [createPreferencesStore()],
      mocks: new Map([
        [
          listHabits,
          [
            {
              id: "1",
              name: "Morning walk",
              cadence: "daily",
              streak: 5,
              completedToday: false,
              notes: "",
            },
          ],
        ],
        [
          createHabit,
          {
            id: "2",
            name: "Drink water",
            cadence: "daily",
            streak: 0,
            completedToday: false,
            notes: "",
          },
        ],
      ]),
      steps: [
        { input: { role: "textbox", name: "New habit" }, value: "Drink water" },
        { click: { role: "button", name: "Add Habit" } },
      ],
      expect: {
        state: "idle",
        ctx: { newName: "", error: null },
        a11y: [
          { role: "heading", name: "Habits", level: 1 },
          { role: "link", name: "Edit Morning walk" },
        ],
      },
    },
    {
      name: "shows error alert when check-in toggle fails",
      stores: [createPreferencesStore()],
      mocks: new Map([
        [
          listHabits,
          [
            {
              id: "1",
              name: "Morning walk",
              cadence: "daily",
              streak: 5,
              completedToday: false,
              notes: "",
            },
          ],
        ],
        [
          toggleHabitCheckIn,
          () => {
            throw new Error("Check-in failed");
          },
        ],
      ]),
      steps: [{ click: { role: "button", name: "Check in Morning walk" } }],
      expect: {
        state: "idle",
        ctx: { error: "Check-in failed" },
        a11y: [
          { role: "alert", name: "Check-in failed" },
          { role: "button", name: "Check in Morning walk" },
        ],
      },
    },
  ],
});
