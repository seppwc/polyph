import { component, createRouter, Router } from "polyph";
import { listHabits } from "../domains/habits/habits.api";
import { appRoutes } from "./routes";
import {
  createPreferencesStore,
  PreferencesStore,
} from "../shared/stores/preferences";

export const App = component("App", {
  stores: { preferences: PreferencesStore },
  view: ({ stores }) => {
    const router = createRouter(appRoutes, {
      stores: () => ({ preferences: stores.preferences.snapshot() }),
    });
    return <Router router={router} />;
  },
  examples: [
    {
      name: "mounts router and shows loading state for habits",
      stores: [createPreferencesStore()],
      mocks: new Map([[listHabits, () => new Promise(() => {})]]),
      expect: {
        state: null,
        a11y: [{ role: "status", name: "Loading habits...", exists: true }],
      },
    },
    {
      name: "mounts router and renders HabitListPage when habits load",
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
      ]),
      expect: {
        state: null,
        a11y: [
          { role: "heading", name: "Habits", level: 1 },
          { role: "link", name: "Edit Morning walk" },
        ],
      },
    },
    {
      name: "mounts router and renders error state when listHabits fails",
      stores: [createPreferencesStore()],
      mocks: new Map([
        [
          listHabits,
          () => {
            throw new Error("API unavailable");
          },
        ],
      ]),
      expect: {
        state: null,
        a11y: [
          { role: "alert", name: "API unavailable" },
          { role: "button", name: "Retry" },
        ],
      },
    },
  ],
});
