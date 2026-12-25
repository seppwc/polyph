---
"@polyph/query": minor
"polyph": minor
---

Undo only the failed write's own change when optimistic writes overlap, invalidate queries in parallel, and validate read args once per request. Endpoints accept an optional stable `id`. Add `runParsed` to read endpoints and `runWith` to write endpoints; code that builds endpoint objects by hand must provide them.
