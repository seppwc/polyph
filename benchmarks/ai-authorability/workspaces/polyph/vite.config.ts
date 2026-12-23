import { defineConfig, type Plugin } from "vite";
import { polyph } from "@polyph/compiler/vite";

function benchmarkMockApiPlugin(): Plugin {
  const todos = [
    { id: "1", title: "Ship Polyph benchmark", notes: "Verify CLI loop and CSS Modules", done: false },
    { id: "2", title: "Review benchmark metrics", notes: "Compare hidden bug counts", done: true },
  ];
  const items = [
    { id: "1", title: "Alpha task", status: "open" },
    { id: "2", title: "Beta task", status: "closed" },
    { id: "3", title: "Gamma task", status: "open" },
  ];

  return {
    name: "benchmark-mock-api",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        if (!url.pathname.startsWith("/api/")) {
          next();
          return;
        }
        res.setHeader("Content-Type", "application/json");

        if (url.pathname === "/api/todos" && req.method === "GET") {
          res.end(JSON.stringify(todos));
          return;
        }

        const todoMatch = /^\/api\/todos\/([^/]+)$/.exec(url.pathname);
        if (todoMatch) {
          const id = decodeURIComponent(todoMatch[1]!);
          const idx = todos.findIndex((t) => t.id === id);
          if (req.method === "GET") {
            if (idx === -1) {
              res.statusCode = 404;
              res.end(JSON.stringify({ error: "Todo not found" }));
              return;
            }
            res.end(JSON.stringify(todos[idx]));
            return;
          }
          if (req.method === "DELETE") {
            if (idx !== -1) todos.splice(idx, 1);
            res.end(JSON.stringify({ deletedId: id }));
            return;
          }
          if (req.method === "PUT") {
            const chunks: Buffer[] = [];
            req.on("data", (c: Buffer) => chunks.push(c));
            req.on("end", () => {
              const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
              if (idx !== -1) {
                todos[idx] = { ...todos[idx]!, ...body };
                res.end(JSON.stringify(todos[idx]));
              } else {
                res.end(JSON.stringify(body));
              }
            });
            return;
          }
        }

        if (url.pathname === "/api/profile" && req.method === "POST") {
          const chunks: Buffer[] = [];
          req.on("data", (c: Buffer) => chunks.push(c));
          req.on("end", () => {
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
            res.end(JSON.stringify({ ok: true, name: body.name ?? "", role: body.role ?? "" }));
          });
          return;
        }

        if (url.pathname === "/api/login" && req.method === "POST") {
          const chunks: Buffer[] = [];
          req.on("data", (c: Buffer) => chunks.push(c));
          req.on("end", () => {
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
            res.end(JSON.stringify({ userId: "u1", email: body.email ?? "user@polyph.dev", token: "dev-token" }));
          });
          return;
        }

        if (url.pathname === "/api/items" && req.method === "GET") {
          const q = (url.searchParams.get("q") ?? "").toLowerCase();
          const status = url.searchParams.get("status") ?? "all";
          const filtered = items.filter(
            (i) =>
              (status === "all" || i.status === status) &&
              i.title.toLowerCase().includes(q),
          );
          res.end(JSON.stringify(filtered));
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [benchmarkMockApiPlugin(), polyph()],
});
