---
"polyph": minor
"@polyph/cli": minor
---

Add `form`, `tasks`, `connect` and `mock`. `form` holds what the user types, shows errors and sends the parsed values as an event. `tasks` run requests beside the current state, one at a time per key. `connect` links a mounted component to DOM libraries, timers and sockets, and must return its cleanup. `mock(endpoint, value)`, `mock.error` and `mock.pending` replace the `Map` in example `mocks`, which still works. Example `input` steps now also set selects. Calling `query(endpoint, args)` in `view` is deprecated in favor of `queries`.
