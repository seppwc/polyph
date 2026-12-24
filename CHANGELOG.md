# Changelog

## v0.2.0 (2026-12-24)

### Features

- feat: add typed event payloads to components, stores, and machines (#26) (`f3e9ef3`)

### Maintenance

- feat(query,machine,core,compiler)!: bind endpoints with .from() (#25) (`db2f8be`)
- feat(machine)!: rename invoke.src to invoke.run (#24) (`5c1a63f`)
- feat!: rename component uses field to stores (#23) (`500f7b9`)
- feat(core,machine,compiler)!: remove on() in favor of send() (#22) (`ea9e092`)
- feat(query,compiler)!: rename defineApi to query.read / query.write (#21) (`9b49424`)
- chore(docs,compiler): make dark mode nav logo text white and silence compiler test/golden lint warnings (`ba03c02`)

## v0.1.3 (2026-12-23)

### Features

- feat(router,compiler): pass redirect helper into route guard context (`c5d93bc`)

### Documentation

- docs(router): remove obsolete nav.go() reference (`c0439ca`)

### Maintenance

- chore(lint): resolve eslint warnings in core, cli, and eslint-config (`ef723da`)

## v0.1.2 (2026-12-23)

### Features

- feat(machine,router): replace env.nav.go with declarative state.redirect and add benchmark dev shells (`a8df1a1`)
- feat(benchmark): add AI-authorability benchmark harness, metrics, and v1 report (#17) (`6f30909`)

### Bug Fixes

- fix(machine,compiler): harden state.redirect typing, runtime guards, and POLYPH310 checks (`b328cbe`)

### Documentation

- docs: enhance machine demo with statechart, trace inspection, and fix docs:dev script (`5a42113`)
- docs: lower dark mode watermark opacity (`fee167f`)
- docs: add hero API definition, rotate animation, background watermark, and root docs script (`365cec7`)
- docs: update query docs for declarative queries and center hero tagline (`95067de`)

## v0.1.1 (2026-12-23)

### Features

- feat: add habit-tracker, declarative queries, HMR untrack fix, and invalidationPolicy (`c842d21`)
- feat(examples): add todo + login reference app (#14) (`015a982`)
- feat(cli): implement polyph digest and polyph new scaffolding (#19) (`4b00d65`)
- feat: add polyph test, component examples/contracts, and testing docs (#18) (`fbd3900`)
- feat(compiler): implement /__polyph dev introspection endpoint (#16) (`a6d5289`)
- feat(core): implement snapshot(), log(), and deterministic replay() (#13) (`059c945`)
- feat(router): add @polyph/router package, JSX primitives, and compiler checks (#12) (`6656265`)
- feat: implement store(), uses, <Scope>, and POLYPH710 (#11) (`e226800`)
- feat(compiler,docs): implement remaining MVP rules, golden tests, and docs (#7) (`ffbe91c`)
- feat(compiler): enhance structured diagnostic engine and formatting (#4) (`dab48ae`)
- feat(compiler): scaffold @polyph/compiler and Vite plugin (#1) (`8a75c4b`)
- feat(core): implement fine-grained signal renderer, <Each>, <Boundary>, and docs (#10) (`a5987fd`)
- feat(query): implement defineApi and TanStack Query cache adapter (#8) (`01dbae2`)
- feat(machine): implement statechart runtime and docs (#5) (`0156545`)
- feat(schema): implement @polyph/schema builder and Standard Schema adapter (#3) (`ec32cad`)
- feat: add name hashing (`18da2bb`)

### Bug Fixes

- fix: erroreous blank string on end of classnames (`e67e81a`)
- fix: linting issues (`0e109aa`)

### Refactors

- refactor: split packages into nested DDD folder structures (`18a3841`)
- refactor: improve DDD and OOP boundaries across packages (`7823253`)
- refactor(router,schema,compiler): decouple schema coercion and extract navigation, store, and route AST helpers (`e805559`)
- refactor(core,compiler): organize core, rename to polyph, and mark public (`ba08615`)

### Documentation

- docs: add contract and examples to hero introduction snippet (`123aa58`)
- docs: update READMEs with current package names and exports (`68c87ad`)
- docs(compiler): document structured diagnostics and polyph check CLI (#4) (`2cfed64`)
- docs: update READMEs and docs intro with design rationale (`421a2e5`)
- docs(research): run pre-compiler LLM authorability experiment (#9) (`59e172a`)
- docs(spec): freeze MVP API surface (#2) (`1ec553f`)

### Tests

- test: refactor and expand test suites across all packages (`8b9b695`)

### Maintenance

- chore: fix ESLint browser/ES2022 env and TS 6.0 moduleResolution/inference (`2c8bcf3`)
- docs,compiler: replace @polyph/core import references with polyph (`7c20dc3`)
- chore(machine): mark @polyph/machine package public (`dc56896`)
- chore(docs): enable GitHub Pages deployment workflow (`72e3efc`)
- chore: reset monorepo with turbo, stub core, and docs (`bbe8026`)
- chore: solid example (`0c3674e`)
- chore: init playground package (`bfd6baa`)
- chore: rename playground to examples (`a9f5307`)
- chore: update playground ts (`af7471f`)
- chore: refactor globals (`c78c8d1`)
- chore: update playgrounds (`5c4829c`)
- chore: update playgrounds (`4e46a62`)
- chore: rollup and output scripts (`e6d7c2c`)
- chore: update dev script (`ad851b3`)
- chore: initial commit (`d02d2ca`)

