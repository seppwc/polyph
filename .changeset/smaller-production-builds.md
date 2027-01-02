---
"polyph": minor
"@polyph/query": minor
"@polyph/compiler": minor
---

Make production builds smaller. `vite build` leaves out component `examples` and the modules only they import. Apps without `query` endpoints no longer include the query cache, which saves about 13 KB gzipped. The default query cache is now created with the first endpoint or the first call to `getDefaultQueryCache()`, not on import.
