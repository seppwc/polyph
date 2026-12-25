import { route, routes, t } from "polyph";
import { LoginPage } from "../domains/auth/LoginPage.polyph";
import { NotFoundPage } from "./NotFoundPage.polyph";
import { TodoFilterSchema } from "../domains/todos/todos.api";
import { TodoEditPage } from "../domains/todos/TodoEditPage.polyph";
import { TodoListPage } from "../domains/todos/TodoListPage.polyph";

export const appRoutes = routes({
  login: route("/login", {
    component: LoginPage,
  }),
  todos: route("/", {
    search: t.object({
      filter: t.default(TodoFilterSchema, "all"),
      q: t.default(t.string(), ""),
    }),
    guard: ({ stores, redirect }) =>
      stores.session.state === "authenticated" ? true : redirect("login"),
    component: TodoListPage,
  }),
  editTodo: route("/todos/:id/edit", {
    params: t.object({ id: t.string() }),
    guard: ({ stores, redirect }) =>
      stores.session.state === "authenticated" ? true : redirect("login"),
    component: TodoEditPage,
  }),
  notFound: route("*", {
    component: NotFoundPage,
  }),
});
