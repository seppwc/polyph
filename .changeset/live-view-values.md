---
"@polyph/compiler": minor
---

Fix values destructured in `view`, `state` included, never updating. Consts computed from them, returned conditions, early returns and `<Each>` rows now stay live, and `POLYPH420` reports what cannot, such as `let` and loops. Also report transitions to missing states (`POLYPH412`), unreachable states (`POLYPH413`), unhandled events (`POLYPH414`), and controls and images without a name (`POLYPH620`). Fixes are marked `safe` or `hint`, typos come with a suggestion, and every code links to its own explanation. Breaking for `--strict` checks, which report the new warnings as errors.
