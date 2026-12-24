import { store, t } from "polyph";

export function createPreferencesStore() {
  return store("Preferences", {
    initial: "ready",
    ctx: {
      hideCompleted: false,
      goalStreak: 7,
    },
    persist: ["hideCompleted", "goalStreak"],
    events: {
      toggleHideCompleted: null,
      setGoalStreak: t.int(),
    },
    states: {
      ready: {
        on: {
          toggleHideCompleted: {
            assign: (ctx) => ({
              hideCompleted: !ctx.hideCompleted,
            }),
          },
          setGoalStreak: {
            assign: (_, env) => ({
              goalStreak: env.event > 0 ? env.event : 7,
            }),
          },
        },
      },
    },
  });
}

export const PreferencesStore = createPreferencesStore();
