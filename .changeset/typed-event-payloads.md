---
"@polyph/machine": minor
"polyph": minor
"@polyph/compiler": minor
"@polyph/cli": minor
---

Add typed `events` declarations to `machine`, `store`, and `component` with per-transition `env.event` typing (including `.from()`), runtime payload validation in development and tests, compiler rule `POLYPH411` for undeclared events, and schema-driven event payload fuzzing in `polyph test`.
