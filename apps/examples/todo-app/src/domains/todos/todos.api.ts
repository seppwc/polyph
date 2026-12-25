import { query, t } from "polyph";

export const TodoSchema = t.object({
  id: t.string(),
  title: t.string(),
  done: t.boolean(),
});

export type Todo = t.infer<typeof TodoSchema>;

export const TodoChangesSchema = t.object({
  title: t.string({ min: 1 }),
  done: t.boolean(),
});

export type TodoChanges = t.infer<typeof TodoChangesSchema>;

export const SessionPayloadSchema = t.object({
  userId: t.string(),
  email: t.string(),
  token: t.string(),
});

export const CredentialsSchema = t.object({
  email: t.email(),
  password: t.string({ min: 4 }),
});

export const loginUser = query.write({
  args: CredentialsSchema,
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

export const TodoFilterSchema = t.enum(["all", "active", "completed"]);

export const listTodos = query.read({
  args: t.object({
    filter: t.default(TodoFilterSchema, "all"),
    q: t.default(t.string(), ""),
  }),
  returns: t.array(TodoSchema),
  run: async ({ filter, q }) => {
    const params = new URLSearchParams({ filter, q });
    const res = await fetch(`/api/todos?${params.toString()}`);
    if (!res.ok) {
      throw new Error("Failed to load todos");
    }
    return res.json();
  },
});

export const getTodo = query.read({
  args: t.object({
    id: t.string(),
  }),
  returns: TodoSchema,
  run: async ({ id }) => {
    const res = await fetch(`/api/todos/${encodeURIComponent(id)}`);
    if (!res.ok) {
      throw new Error("Todo not found");
    }
    return res.json();
  },
});

export const createTodo = query.write({
  args: t.object({
    title: t.string(),
  }),
  returns: TodoSchema,
  invalidates: [listTodos],
  run: async ({ title }) => {
    const res = await fetch("/api/todos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (!res.ok) {
      throw new Error("Failed to create todo");
    }
    return res.json();
  },
});

export const updateTodo = query.write({
  args: t.object({
    id: t.string(),
    title: t.string(),
    done: t.boolean(),
  }),
  returns: TodoSchema,
  invalidates: [listTodos, { query: getTodo, args: ({ id }) => ({ id }) }],
  run: async ({ id, title, done }) => {
    const res = await fetch(`/api/todos/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, done }),
    });
    if (!res.ok) {
      throw new Error("Failed to update todo");
    }
    return res.json();
  },
});

export const deleteTodo = query.write({
  args: t.object({
    id: t.string(),
    filter: t.default(TodoFilterSchema, "all"),
    q: t.default(t.string(), ""),
  }),
  returns: t.object({
    deletedId: t.string(),
  }),
  invalidates: [listTodos],
  optimistic: {
    query: listTodos,
    args: ({ filter, q }) => ({ filter, q }),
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
