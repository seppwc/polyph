---
"@polyph/machine": major
"polyph": major
"@polyph/compiler": minor
"@polyph/cli": patch
---

BREAKING CHANGE: Remove `on()` from `view`, `stores.<key>`, and `MachineInstance` with no alias; use `() => send(...)` instead.
