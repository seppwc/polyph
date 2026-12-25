---
"@polyph/compiler": minor
---

Fix exported components being undefined to later module code under HMR, and report `POLYPH404` only for the machine's own `ctx` and `stores`. Analyzers can `preload` files into one shared TypeScript program, and the Vite plugin accepts an `analyzer`.
