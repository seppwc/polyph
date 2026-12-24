---
"@polyph/query": major
"@polyph/machine": major
"polyph": major
"@polyph/compiler": major
"@polyph/cli": patch
---

BREAKING CHANGE: Bind endpoints with `.from()` in `queries` and `invoke.run`, allow omitting `args` on endpoints, remove `env.queries`, add `idle` status and `refetch` to `QueryResult`, and disallow `endpoint.run()` inside components.
