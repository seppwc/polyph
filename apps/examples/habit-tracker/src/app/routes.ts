import { route, routes, t } from "polyph";
import { CadenceFilterSchema } from "../domains/habits/habits.api";
import { HabitDetailPage } from "../domains/habits/HabitDetailPage.polyph";
import { HabitListPage } from "../domains/habits/HabitListPage.polyph";
import { NotFoundPage } from "./NotFoundPage.polyph";

export const appRoutes = routes({
  habits: route("/", {
    search: t.object({
      cadence: t.default(CadenceFilterSchema, "all"),
      q: t.default(t.string(), ""),
    }),
    component: HabitListPage,
  }),
  detail: route("/habits/:id", {
    params: t.object({ id: t.string() }),
    component: HabitDetailPage,
  }),
  notFound: route("*", {
    component: NotFoundPage,
  }),
});
