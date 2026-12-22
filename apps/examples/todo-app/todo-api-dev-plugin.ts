import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

interface TodoRecord {
  id: string;
  title: string;
  done: boolean;
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

export function todoApiDevPlugin(): Plugin {
  const todos: TodoRecord[] = [
    { id: "1", title: "Review Polyph docs", done: true },
    { id: "2", title: "Build Todo reference app", done: false },
    { id: "3", title: "Run polyph check --strict", done: false },
  ];
  let nextId = 4;

  return {
    name: "todo-api-dev",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? "";
        const url = new URL(rawUrl, "http://localhost");
        const pathname = url.pathname;

        if (!pathname.startsWith("/api/")) {
          next();
          return;
        }

        if (pathname === "/api/login" && req.method === "POST") {
          readJsonBody(req)
            .then((body) => {
              const email = String(body.email ?? "").trim();
              const password = String(body.password ?? "");
              if (!email || password.length < 4) {
                sendJson(res, 401, { error: "Invalid email or password" });
                return;
              }
              sendJson(res, 200, {
                userId: "user-1",
                email,
                token: "dev-session-token",
              });
            })
            .catch(() => sendJson(res, 400, { error: "Invalid JSON" }));
          return;
        }

        if (pathname === "/api/todos" && req.method === "GET") {
          const filter = url.searchParams.get("filter") ?? "all";
          const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
          const filtered = todos.filter((item) => {
            if (filter === "active" && item.done) return false;
            if (filter === "completed" && !item.done) return false;
            if (q && !item.title.toLowerCase().includes(q)) return false;
            return true;
          });
          sendJson(res, 200, filtered);
          return;
        }

        if (pathname === "/api/todos" && req.method === "POST") {
          readJsonBody(req)
            .then((body) => {
              const title = String(body.title ?? "").trim();
              if (!title) {
                sendJson(res, 400, { error: "Title is required" });
                return;
              }
              const created: TodoRecord = {
                id: String(nextId++),
                title,
                done: false,
              };
              todos.push(created);
              sendJson(res, 201, created);
            })
            .catch(() => sendJson(res, 400, { error: "Invalid JSON" }));
          return;
        }

        const todoMatch = /^\/api\/todos\/([^/]+)$/.exec(pathname);
        if (todoMatch) {
          const todoId = decodeURIComponent(todoMatch[1]!);
          const idx = todos.findIndex((item) => item.id === todoId);
          if (idx === -1) {
            sendJson(res, 404, { error: "Todo not found" });
            return;
          }

          if (req.method === "GET") {
            sendJson(res, 200, todos[idx]);
            return;
          }

          if (req.method === "PATCH") {
            readJsonBody(req)
              .then((body) => {
                const current = todos[idx]!;
                const nextTitle =
                  typeof body.title === "string"
                    ? body.title.trim()
                    : current.title;
                const nextDone =
                  typeof body.done === "boolean" ? body.done : current.done;
                const updated: TodoRecord = {
                  id: current.id,
                  title: nextTitle || current.title,
                  done: nextDone,
                };
                todos[idx] = updated;
                sendJson(res, 200, updated);
              })
              .catch(() => sendJson(res, 400, { error: "Invalid JSON" }));
            return;
          }

          if (req.method === "DELETE") {
            todos.splice(idx, 1);
            sendJson(res, 200, { deletedId: todoId });
            return;
          }
        }

        sendJson(res, 404, { error: "Unknown API endpoint" });
      });
    },
  };
}
