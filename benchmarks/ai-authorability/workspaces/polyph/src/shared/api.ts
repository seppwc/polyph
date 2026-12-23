import { defineApi, t } from "polyph";

export const TodoSchema = t.object({
  id: t.string(),
  title: t.string(),
  done: t.boolean(),
});

export type Todo = t.infer<typeof TodoSchema>;

export const TodoDetailSchema = t.object({
  id: t.string(),
  title: t.string(),
  notes: t.string(),
  done: t.boolean(),
});

export type TodoDetailItem = t.infer<typeof TodoDetailSchema>;

export const ProfileResultSchema = t.object({
  ok: t.boolean(),
  name: t.string(),
  role: t.string(),
});

export const SessionPayloadSchema = t.object({
  userId: t.string(),
  email: t.string(),
  token: t.string(),
});

export const SearchItemSchema = t.object({
  id: t.string(),
  title: t.string(),
  status: t.string(),
});

export type SearchItem = t.infer<typeof SearchItemSchema>;

export const listTodos = defineApi.read({
  args: t.object({}),
  returns: t.array(TodoSchema),
  run: async () => {
    const res = await fetch("/api/todos");
    if (!res.ok) {
      throw new Error("Failed to load todos");
    }
    return res.json();
  },
});

export const getTodo = defineApi.read({
  args: t.object({ id: t.string() }),
  returns: TodoDetailSchema,
  run: async ({ id }) => {
    const res = await fetch(`/api/todos/${encodeURIComponent(id)}`);
    if (!res.ok) {
      throw new Error("Todo not found");
    }
    return res.json();
  },
});

export const updateTodo = defineApi.write({
  args: TodoSchema,
  returns: TodoSchema,
  invalidates: [listTodos, { query: getTodo, args: ({ id }) => ({ id }) }],
  run: async ({ id, title, done }) => {
    const res = await fetch(`/api/todos/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, title, done }),
    });
    if (!res.ok) {
      throw new Error("Failed to update todo");
    }
    return res.json();
  },
});

export const deleteTodo = defineApi.write({
  args: t.object({ id: t.string() }),
  returns: t.object({ deletedId: t.string() }),
  invalidates: [listTodos],
  optimistic: {
    query: listTodos,
    args: () => ({}),
    apply: (items, { id }) => items.filter((item) => item.id !== id),
  },
  run: async ({ id }) => {
    const res = await fetch(`/api/todos/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      throw new Error("Failed to delete todo");
    }
    return res.json();
  },
});

export const submitProfile = defineApi.write({
  args: t.object({ name: t.string(), role: t.string() }),
  returns: ProfileResultSchema,
  run: async ({ name, role }) => {
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, role }),
    });
    if (!res.ok) {
      throw new Error("Failed to save profile");
    }
    return res.json();
  },
});

export const loginUser = defineApi.write({
  args: t.object({ email: t.string(), password: t.string() }),
  returns: SessionPayloadSchema,
  run: async ({ email, password }) => {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      throw new Error("Invalid email or password");
    }
    return res.json();
  },
});

export const searchItems = defineApi.read({
  args: t.object({
    q: t.default(t.string(), ""),
    status: t.default(t.string(), "all"),
  }),
  returns: t.array(SearchItemSchema),
  run: async ({ q, status }) => {
    const params = new URLSearchParams({ q, status });
    const res = await fetch(`/api/items?${params.toString()}`);
    if (!res.ok) {
      throw new Error("Search failed");
    }
    return res.json();
  },
});
