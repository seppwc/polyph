---
"polyph": minor
"@polyph/router": minor
"@polyph/query": minor
---

Add `lazy(() => import(...))` to load a page's code when it is first shown, and `title` on `route()` to set the document title. `endpoint.from(select, { keepPrevious: true })` keeps showing the previous data, with `isPrevious: true`, while data for new args loads.
