import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

interface HabitRecord {
  id: string;
  name: string;
  cadence: string;
  streak: number;
  completedToday: boolean;
  notes: string;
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

export function habitApiDevPlugin(): Plugin {
  const habits: HabitRecord[] = [
    {
      id: "1",
      name: "Morning walk",
      cadence: "daily",
      streak: 5,
      completedToday: true,
      notes: "20 minutes around the park before coffee.",
    },
    {
      id: "2",
      name: "Read 20 pages",
      cadence: "daily",
      streak: 3,
      completedToday: false,
      notes: "Technical book or fiction before bed.",
    },
    {
      id: "3",
      name: "Weekly review",
      cadence: "weekly",
      streak: 4,
      completedToday: false,
      notes: "Clean inbox and plan next week.",
    },
  ];
  let nextId = 4;

  return {
    name: "habit-api-dev",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? "";
        const url = new URL(rawUrl, "http://localhost");
        const pathname = url.pathname;

        if (!pathname.startsWith("/api/")) {
          next();
          return;
        }

        if (pathname === "/api/habits" && req.method === "GET") {
          const cadence = url.searchParams.get("cadence") ?? "all";
          const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
          const filtered = habits.filter((item) => {
            if (cadence !== "all" && item.cadence !== cadence) return false;
            if (q && !item.name.toLowerCase().includes(q)) return false;
            return true;
          });
          sendJson(res, 200, filtered);
          return;
        }

        if (pathname === "/api/habits" && req.method === "POST") {
          readJsonBody(req)
            .then((body) => {
              const name = String(body.name ?? "").trim();
              const cadence = body.cadence === "weekly" ? "weekly" : "daily";
              if (!name) {
                sendJson(res, 400, { error: "Habit name is required" });
                return;
              }
              const created: HabitRecord = {
                id: String(nextId++),
                name,
                cadence,
                streak: 0,
                completedToday: false,
                notes: "",
              };
              habits.push(created);
              sendJson(res, 201, created);
            })
            .catch(() => sendJson(res, 400, { error: "Invalid JSON" }));
          return;
        }

        const habitMatch = /^\/api\/habits\/([^/]+)$/.exec(pathname);
        if (habitMatch) {
          const habitId = decodeURIComponent(habitMatch[1]!);
          const idx = habits.findIndex((item) => item.id === habitId);
          if (idx === -1) {
            sendJson(res, 404, { error: "Habit not found" });
            return;
          }

          if (req.method === "GET") {
            sendJson(res, 200, habits[idx]);
            return;
          }

          if (req.method === "PATCH") {
            readJsonBody(req)
              .then((body) => {
                const current = habits[idx]!;
                const nextName =
                  typeof body.name === "string"
                    ? body.name.trim()
                    : current.name;
                const nextCadence =
                  body.cadence === "daily" || body.cadence === "weekly"
                    ? body.cadence
                    : current.cadence;
                const nextNotes =
                  typeof body.notes === "string" ? body.notes : current.notes;
                const nextCompleted =
                  typeof body.completedToday === "boolean"
                    ? body.completedToday
                    : current.completedToday;

                let nextStreak = current.streak;
                if (nextCompleted !== current.completedToday) {
                  nextStreak = nextCompleted
                    ? current.streak + 1
                    : Math.max(0, current.streak - 1);
                }

                const updated: HabitRecord = {
                  id: current.id,
                  name: nextName || current.name,
                  cadence: nextCadence,
                  streak: nextStreak,
                  completedToday: nextCompleted,
                  notes: nextNotes,
                };
                habits[idx] = updated;
                sendJson(res, 200, updated);
              })
              .catch(() => sendJson(res, 400, { error: "Invalid JSON" }));
            return;
          }

          if (req.method === "DELETE") {
            habits.splice(idx, 1);
            sendJson(res, 200, { deletedId: habitId });
            return;
          }
        }

        sendJson(res, 404, { error: "Unknown API endpoint" });
      });
    },
  };
}
