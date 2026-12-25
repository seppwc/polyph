---
"@polyph/cli": patch
"polyph": patch
---

Fix `polyph test` crashing with "The URL must be of scheme file" in projects without `"type": "module"`. Accessible names no longer get a space between adjacent pieces of text: `<button>{message}. Try again</button>` is named "Offline. Try again", not "Offline . Try again". Update `examples` that expect the extra space.
