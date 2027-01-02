---
"polyph": patch
---

Let `emit("onPress")` type check when the event is declared with `t.event()` and has no payload. A missing payload is still an error for events that declare one.
