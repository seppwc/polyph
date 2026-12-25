---
"polyph": minor
---

Keep layout routes mounted when only child params or search params change, so their local state now survives those navigations. Update `<Each>` rows and primitive items when data changes, stop DOM updates from modifying `ctx`, and finish the current update batch when one update throws. Leaving an `invoke` state no longer cancels a read other components share. `app.log()` keeps the latest 500 events of each kind (`mount({ maxTraceLength })`), and stores write to storage only when a persisted key changes. Add `listAccessibleElements`.
