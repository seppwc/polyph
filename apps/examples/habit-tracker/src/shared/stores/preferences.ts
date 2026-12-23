import { store } from "polyph";

export function createPreferencesStore() {
  return store("Preferences", {
    initial: "ready",
    ctx: {
      hideCompleted: false,
      goalStreak: 7,
    },
    persist: ["hideCompleted", "goalStreak"],
    states: {
      ready: {
        on: {
          toggleHideCompleted: {
            assign: (ctx) => ({
              hideCompleted: !ctx.hideCompleted,
            }),
          },
          setGoalStreak: {
            assign: (_, env) => {
              const parsed = Number(env.event);
              return {
                goalStreak:
                  Number.isFinite(parsed) && parsed > 0
                    ? Math.floor(parsed)
                    : 7,
              };
            },
          },
        },
      },
    },
  });
}

export const PreferencesStore = createPreferencesStore();
