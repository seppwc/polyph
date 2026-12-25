import { lazy, route, routes, t } from "polyph";
import { LoginPage } from "../domains/auth/LoginPage.polyph";
import { NotFoundPage } from "./NotFoundPage.polyph";
import { TodoFilterSchema } from "../domains/todos/todos.api";
import { TodoListPage } from "../domains/todos/TodoListPage.polyph";

export const appRoutes = routes({
  login: route("/login", {
    title: "Sign in",
    component: LoginPage,
  }),
  todos: route("/", {
    title: "Todos",
    search: t.object({
      filter: t.default(TodoFilterSchema, "all"),
      q: t.default(t.string(), ""),
    }),
    guard: ({ stores, redirect }) =>
      stores.session.state === "authenticated" ? true : redirect("login"),
    component: TodoListPage,
  }),
  editTodo: route("/todos/:id/edit", {
    title: "Edit todo",
    params: t.object({ id: t.string() }),
    guard: ({ stores, redirect }) =>
      stores.session.state === "authenticated" ? true : redirect("login"),
    component: lazy(() =>
      import("../domains/todos/TodoEditPage.polyph").then(
        ({ TodoEditPage }) => TodoEditPage,
      ),
    ),
  }),
  notFound: route("*", {
    title: "Not found",
    component: NotFoundPage,
  }),
});
