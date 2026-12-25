---
"@polyph/compiler": minor
---

Report events handled by both `tasks` and a state (`POLYPH415`) and the deprecated `query()` call in `view` (`POLYPH520`), which stays a warning with `--strict`. `POLYPH540` now also covers endpoints bound with `.from(...)` whose types cannot be resolved.
