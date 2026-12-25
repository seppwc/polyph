---
"@polyph/machine": patch
"polyph": patch
---

Accept `assign: () => ({ mode: "edit" })` when `ctx.mode` is a union such as `"view" | "edit"`, without `as const`.
