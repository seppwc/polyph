# Changelog

## v0.6.0 (2027-01-02)

### Features

- feat: leave examples and unused query code out of production builds (#46) (`2ded593`)
- feat(docs): cut the landing headline out of the hero symbol (`ec8ca50`)
- feat(docs): show the Polyph symbol in the landing hero (`9aa3849`)
- feat(docs): highlight AI in the landing headline (`941bf94`)
- feat(docs): highlight trust in the landing headline (`a070644`)

### Bug Fixes

- fix(core): let emit() omit the payload for t.event() without one (#45) (`9a980d6`)

### Documentation

- docs: tighten the landing page intro (#41) (`7c4012a`)
- docs: default terminal examples to npm, with yarn and pnpm tabs (#39) (`0b4e8e8`)
- docs: show the MCP server on the landing page (#38) (`a667b58`)
- docs: describe 0.5.0 as the published version (#37) (`fb48d6b`)

### Maintenance

- style(docs): move the hero mark clear of the headline (`3a35dfa`)
- style(docs): remove the frosted glass from the hero (`c73d91a`)
- style(docs): square the corners of the hero glass (#40) (`6eb713c`)
- style(docs): lighten the hero glass on phones (`d6c98b3`)
- style(docs): round the corners of the hero glass (`0cb196f`)
- style(docs): enlarge the hero symbol and slide it under the glass (`9824a08`)
- style(docs): extend the frosted glass behind the whole headline (`4992ac5`)
- style(docs): replace the hero symbol cutout with frosted glass (`f72ad33`)
- style(docs): make the hero symbol fade more gradual (`6738ed1`)
- style(docs): fade the hero symbol into the headline cutout (`4fe540d`)
- style(docs): slant the hero symbol cutout to match its tilt (`f3aaff7`)
- style(docs): cut blocks instead of letters out of the hero symbol (`91517d8`)
- style(docs): place the hero symbol beside the headline on phones (`b5a9d1b`)
- style(docs): use yellow instead of brown for light mode highlights (`f097dbf`)
- style(docs): thicken the hero symbol outlines (`e21a64f`)
- style(docs): fade the hero symbol outlines more steeply (`9077f85`)

## v0.5.0 (2026-12-27)

### Features

- feat: use SolidJS libraries without Vite settings (#36) (`d496d8d`)

### Bug Fixes

- fix(cli): run each command once when installed with npm (#35) (`5bda7f8`)
- fix(core): show form errors after a click instead of during it (#34) (`28e0048`)

### Documentation

- docs: describe 0.4.0 as the published version (#33) (`49de2b0`)

## v0.4.0 (2026-12-27)

### Features

- feat(core): add lazy pages, route titles and keepPrevious queries (`0503e18`)
- feat(cli): add check --fix, explain, test --suggest, mcp and a richer digest (`e26bfd3`)
- feat(cli): accept mock lists and select inputs in examples (`63ed5f9`)
- feat(compiler): check task events and deprecate query in view (`d9f3c0d`)
- feat(core): add form, tasks, connect and mock (`41ca175`)
- feat(core): ship JSX types and a base tsconfig (`454b5f1`)
- feat(machine): type transition targets and add transition effects (`3ef202d`)
- feat(schema): add constraints, enum, literal, record, nullable and email (`8c623ca`)
- feat(schema): coerce repeated string values into array fields (`b3b5578`)

### Bug Fixes

- fix(cli): run tests in CommonJS projects and name elements as they read (`1a4dbab`)
- fix(machine): keep literals returned by assign (`e829542`)
- fix(compiler): keep view values live and check the state graph (`c13d8d2`)
- fix(cli): make polyph test match what users and the app do (`dc94e86`)
- fix(compiler): register HMR components where they are declared (`2288cd0`)
- fix(core): keep layouts mounted and list rows up to date (`440abd6`)
- fix(router): keep the URL in step with the matched route (`3ddab4f`)
- fix(query): undo only the failed write when optimistic updates overlap (`322847a`)
- fix(machine): run each transition to completion (`93a0d2b`)

### Refactors

- refactor(examples): title the todo routes and load the edit page on demand (`727cd61`)
- refactor(examples): use form, tasks, queries and mock (`a2e3f4e`)

### Documentation

- docs: add a landing page, tutorials and a SolidJS libraries guide (#31) (`39d4bec`)
- docs: pin Vite and TypeScript in the install command (`2d984cf`)
- docs: add a tutorial, guides and an API overview, and expand the reference (`7dc9bc8`)
- docs: cover forms, tasks, connect, lazy pages and the new commands (`aea4845`)
- docs: add branch naming rule to agent guide (#28) (`dacfd22`)
- docs: describe unreleased runtime and test runner behavior (`8640e57`)
- docs: remove unreleased note on docs (`81d4ad4`)

### Maintenance

- chore: add a workflow that bumps and tags a release (#32) (`e676dec`)
- chore(benchmark): declare events so the Polyph arm runs again (`71cdc16`)
- ci: type-check all packages (`57d4fce`)

## v0.3.0 (2026-12-25)

Not published to npm. These changes shipped in v0.4.0.

### Features

- feat(core): add lazy pages, route titles and keepPrevious queries (`0503e18`)
- feat(cli): add check --fix, explain, test --suggest, mcp and a richer digest (`e26bfd3`)
- feat(cli): accept mock lists and select inputs in examples (`63ed5f9`)
- feat(compiler): check task events and deprecate query in view (`d9f3c0d`)
- feat(core): add form, tasks, connect and mock (`41ca175`)
- feat(core): ship JSX types and a base tsconfig (`454b5f1`)
- feat(machine): type transition targets and add transition effects (`3ef202d`)
- feat(schema): add constraints, enum, literal, record, nullable and email (`8c623ca`)
- feat(schema): coerce repeated string values into array fields (`b3b5578`)

### Bug Fixes

- fix(cli): run tests in CommonJS projects and name elements as they read (`1a4dbab`)
- fix(machine): keep literals returned by assign (`e829542`)
- fix(compiler): keep view values live and check the state graph (`c13d8d2`)
- fix(cli): make polyph test match what users and the app do (`dc94e86`)
- fix(compiler): register HMR components where they are declared (`2288cd0`)
- fix(core): keep layouts mounted and list rows up to date (`440abd6`)
- fix(router): keep the URL in step with the matched route (`3ddab4f`)
- fix(query): undo only the failed write when optimistic updates overlap (`322847a`)
- fix(machine): run each transition to completion (`93a0d2b`)

### Refactors

- refactor(examples): title the todo routes and load the edit page on demand (`727cd61`)
- refactor(examples): use form, tasks, queries and mock (`a2e3f4e`)

### Documentation

- docs: add a tutorial, guides and an API overview, and expand the reference (`7dc9bc8`)
- docs: cover forms, tasks, connect, lazy pages and the new commands (`aea4845`)
- docs: add branch naming rule to agent guide (#28) (`dacfd22`)
- docs: describe unreleased runtime and test runner behavior (`8640e57`)
- docs: remove unreleased note on docs (`81d4ad4`)

### Maintenance

- chore(benchmark): declare events so the Polyph arm runs again (`71cdc16`)
- ci: type-check all packages (`57d4fce`)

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

