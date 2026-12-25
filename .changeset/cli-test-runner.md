---
"@polyph/cli": minor
---

Fix `polyph test` clicking a wrapper instead of the button inside it, stopping at the first file that fails to load, and skipping `optimistic` and `invalidates` for mocked writes. Steps now find elements by the same roles and names as `expect.a11y`. Breaking for programmatic use: `PolyphTestRunner`, `PolyphDigestGenerator`, `ComponentScaffolder`, `PolyphCli`, and the commands that use them take their dependencies explicitly, and `FileSystemPort` requires `writeFile` and `mkdir`. `runCli` and `runPolyphTests` are unchanged.
