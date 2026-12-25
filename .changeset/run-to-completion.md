---
"@polyph/machine": minor
"polyph": minor
---

Run each transition to completion: an event sent during a transition is queued and handled afterwards, and `send` returns `true` for it. Event payload schemas now apply defaults and transforms in production, a throwing `assign` leaves the machine unchanged, and `after` delays longer than 24.8 days no longer fire at once. Add the `onTransition` machine option.
