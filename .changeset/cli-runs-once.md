---
"@polyph/cli": patch
---

Fix every `polyph` command running twice at the same time when installed with npm. `polyph test` could report failures that were not real.
