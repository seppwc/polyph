import { route, routes, t } from "polyph";
import { LoginPage } from "../domains/auth/LoginPage.polyph";
import { NotFoundPage } from "./NotFoundPage.polyph";
import { TodoEditPage } from "../domains/todos/TodoEditPage.polyph";
import { TodoListPage } from "../domains/todos/TodoListPage.polyph";

export const appRoutes = routes({
  login: route("/login", {
    component: LoginPage,
  }),
  todos: route("/", {
    search: t.object({
      filter: t.default(t.string(), "all"),
      q: t.default(t.string(), ""),
    }),
    guard: ({ stores }) =>
      stores.session.state === "authenticated" ? true : appRoutes.login(),
    component: TodoListPage,
  }),
  editTodo: route("/todos/:id/edit", {
    params: t.object({ id: t.string() }),
    guard: ({ stores }) =>
      stores.session.state === "authenticated" ? true : appRoutes.login(),
    component: TodoEditPage,
  }),
  notFound: route("*", {
    component: NotFoundPage,
  }),
});
