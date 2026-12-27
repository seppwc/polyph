# Polyph Docs

This Nextra site serves the Polyph documentation in `apps/docs`.

## Commands

Run the local documentation server from the repository root:

```bash
pnpm --filter docs dev
```

Build the static documentation site:

```bash
pnpm --filter docs build
```

## Terminal examples

Write commands for npm in a `bash` block. The build shows them for npm, Yarn, and pnpm, in tabs:

````md
```bash
npm install -D typescript
npx tsc --noEmit
```
````

The build fails for an npm command that it cannot convert. Add a rule for it to `CONVERSIONS` in `package-managers/convert-npm-commands.js`.
