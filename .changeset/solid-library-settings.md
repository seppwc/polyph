---
"@polyph/compiler": minor
"@polyph/cli": minor
---

Use SolidJS libraries without Vite settings. The Vite plugin finds the installed ones, shares one copy of Solid with them during development, and lets `polyph test` load their browser builds. `polyph test` also provides more of what these libraries expect from a page, such as `getComputedStyle` and `NodeFilter`.
