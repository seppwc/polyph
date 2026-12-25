---
"@polyph/machine": minor
"polyph": minor
---

Type `to` and `initial` as the state names of the definition, so a misspelled target fails the type check. Add `effect` to transitions, which runs with the typed event once the new state is set. Breaking for code that passes type arguments explicitly: `machine`, `store`, `component` and their definition types take the state name union where they took the `states` type.
