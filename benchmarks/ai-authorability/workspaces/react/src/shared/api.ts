export interface Todo {
  id: string;
  title: string;
  done: boolean;
}

export interface TodoDetailItem {
  id: string;
  title: string;
  notes: string;
  done: boolean;
}

export interface ProfileResult {
  ok: boolean;
  name: string;
  role: string;
}

export interface SessionPayload {
  userId: string;
  email: string;
  token: string;
}

export interface SearchItem {
  id: string;
  title: string;
  status: "open" | "closed";
}

export async function listTodos(signal?: AbortSignal): Promise<Todo[]> {
  const res = await fetch("/api/todos", { signal });
  if (!res.ok) {
    throw new Error("Failed to load todos");
  }
  return res.json();
}

export async function getTodo(
  id: string,
  signal?: AbortSignal,
): Promise<TodoDetailItem> {
  const res = await fetch(`/api/todos/${encodeURIComponent(id)}`, { signal });
  if (!res.ok) {
    throw new Error("Todo not found");
  }
  return res.json();
}

export async function updateTodo(args: Todo): Promise<Todo> {
  const res = await fetch(`/api/todos/${encodeURIComponent(args.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    throw new Error("Failed to update todo");
  }
  return res.json();
}

export async function deleteTodo(
  id: string,
): Promise<{ deletedId: string }> {
  const res = await fetch(`/api/todos/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error("Failed to delete todo");
  }
  return res.json();
}

export async function submitProfile(args: {
  name: string;
  role: string;
}): Promise<ProfileResult> {
  const res = await fetch("/api/profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    throw new Error("Failed to save profile");
  }
  return res.json();
}

export async function loginUser(args: {
  email: string;
  password: string;
}): Promise<SessionPayload> {
  const res = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    throw new Error("Invalid email or password");
  }
  return res.json();
}

export async function searchItems(
  args: { q?: string; status?: string },
  signal?: AbortSignal,
): Promise<SearchItem[]> {
  const params = new URLSearchParams({
    q: args.q ?? "",
    status: args.status ?? "all",
  });
  const res = await fetch(`/api/items?${params.toString()}`, { signal });
  if (!res.ok) {
    throw new Error("Search failed");
  }
  return res.json();
}
