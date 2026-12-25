# Project Agent Rules

Before analyzing or changing this repository, read and follow [`CONTRIBUTING.md`](./CONTRIBUTING.md), [`AI_POLICY.md`](./AI_POLICY.md), and the [pull request template](./.github/PULL_REQUEST_TEMPLATE.md). Their requirements apply to AI-assisted contributions. The contributor must understand and verify every submitted change and communicate in their own voice.

## Establish the Problem

- Describe the reproduction or observable failure before fixing a bug. An unusual internal state alone does not justify more code.
- Check whether the behavior is already supported, fixed, or tracked before proposing a new feature or workaround.
- Keep each change focused on one topic. Assess unrelated findings separately.

## Choose the Smallest Correct Change

- Trace the failure to its root cause. Check existing state and behavior before adding fields, helpers, wrappers, overloads, or dependencies.
- Keep bundler-specific corrections in the affected plugin (`packages/babel-plugin`, `packages/vite-plugin`, `packages/rollup-plugin`) when possible. Do not broaden `@vaporcss/core` types or behavior to accommodate a single bundler unless a local correction cannot work.
- Read relevant tests and previous fixes before changing behavior. Preserve intentional behavior and compatibility, and identify breaking behavior changes even when public signatures stay the same.
- Add compatibility code only for a demonstrated requirement within supported environments. Do not add fallbacks for hypothetical callers.
- Verify automated review findings against the code and execution path before expanding a change.

## Prove Bug Fixes

- Include a regression test for each claimed fix that fails without the fix and passes with it.
- Test observable behavior and confirm that the selected tests actually execute (a setup failure or unrelated error is not regression evidence).
- Run the verification commands in `CONTRIBUTING.md` (`pnpm build`, `pnpm test`, `pnpm lint`) and record any missing or unrun checks instead of claiming verification.

## Check Related Plugins

- Trace shared behavior across `@vaporcss/babel-plugin`, `@vaporcss/vite-plugin`, and `@vaporcss/rollup-plugin` when changing compiler output, plugin options, or transforms.
- Check corresponding behavior, public types, JSDoc, and tests in affected packages while preserving differences justified by each bundler's model.

## Document and Report the Result

- Update source JSDoc and documentation (`README.md`, `packages/*/README.md`, `apps/docs/pages/**`) for changed public APIs, options, and behavior.
- Report what changed, why it changed, and what was verified, distinguishing checks run on the current code from older, pending, or unavailable results.

## Clean Code Standards

- **Naming & Clarity**: Use descriptive names that reveal intent. Avoid abbreviations and generic names like `data`, `item`, or `temp`.
- **Small Functions & Early Returns**: Keep functions focused on one responsibility. Use guard clauses to avoid deep nesting.
- **Strict Types & Error Handling**: Avoid `any`; narrow `unknown` types explicitly. Never swallow errors—add context or rethrow.
- **No Dead Code or Magic Numbers**: Remove unused imports, variables, and commented-out code. Extract magic numbers into named constants.

```typescript
// ❌ BAD
function proc(d: any) {
  if (d) {
    if (d.status === 200) {
      return d.val;
    }
  }
  return null;
}

// ✅ GOOD
const HTTP_OK = 200;

function extractValue(
  response: { status: number; value: string } | null,
): string | null {
  if (!response || response.status !== HTTP_OK) {
    return null;
  }
  return response.value;
}
```

## OOP: Composition Over Inheritance

- **Default to composition**: Inject dependencies and delegate behaviour to collaborator objects instead of extending base classes just to share code.
- **Keep hierarchies shallow**: Avoid multi-level inheritance chains that couple subclasses to parent internals.
- **When inheritance is clearly better**: Use inheritance only for a true "is-a" relationship where subclasses customize or specialize behaviour (e.g., template methods, polymorphic variants) rather than merely reusing utilities.

```typescript
// ❌ BAD: Inheriting just to reuse utility behaviour
class BaseCompiler {
  protected hash(input: string): string {
    /* ... */ return input;
  }
}
class StyleCompiler extends BaseCompiler {
  /* ... */
}

// ✅ GOOD: Composing collaborators
interface Hasher {
  hash(input: string): string;
}

class StyleCompiler {
  constructor(private readonly hasher: Hasher) {}
  compile(input: string) {
    return this.hasher.hash(input);
  }
}

// ✅ GOOD: Inheritance for clear polymorphic behaviour specialization
abstract class RuleFormatter {
  format(rule: string): string {
    return `${this.prefix()}${rule}`;
  }
  protected abstract prefix(): string;
}
```

## DDD: Domain-First Bounded Contexts

- **Domain first**: Model core business concepts as value objects, entities, and domain services using ubiquitous language before designing adapters or I/O.
- **Keep domain pure**: Domain modules must not depend on bundler, AST, framework, or transport details; invert dependencies through ports/adapters.
- **Respect bounded contexts**: Keep each context's models self-contained and communicate across context boundaries via explicit contracts or anti-corruption layers.

```typescript
// ❌ BAD: Domain rule coupled to Babel AST / bundler internals
export class StyleRule {
  static fromAst(path: NodePath<t.ObjectProperty>) {
    /* ... */
  }
}

// ✅ GOOD: Pure domain value object + adapter in outer context
export class StyleRule {
  static create(input: StyleRuleInput): StyleRule {
    /* ... */
  }
}

// In babel-plugin adapter context:
const styleInput = evaluator.evaluateObject(arg); // translates AST -> domain input
const { rules } = compiler.compile(styleInput);
```

## Testing Standards (`**/*.test.{ts,tsx}`)

- **Arrange-Act-Assert**: Keep each section small (2–3 lines), separated by blank lines, with no narration comments. Place helpers at the bottom of the topmost `describe` block.
- **Important values stay in the test**: Keep key inputs and expected values as visible primitives at the call site—avoid opaque `expected` blobs or `help()`/`setup()` names.
- **One behavioural concept per test & DAMP over DRY**: Name tests like specifications. Allow repeated setup across tests when it keeps each test self-contained.
- **Test state, not interactions**: Assert on returned values, thrown errors, or 1st-level persist/collaborator inputs—not internal method call sequences.
- **Prefer real implementations over mocks**: Order of preference: Real > Fake > Canned Stub > Mock. Double only 1st-level collaborators; keep doubles dumb and fresh per test.
- **Prune redundancy**: Every test must guard a distinct mutant. Merge input-only variants with `it.each`, drop subset/guard assertions (`toBeDefined()` before `.x`), and use `toThrow`/`rejects.toThrow` instead of `try`/`catch`.

## Documentation Upkeep

- **Sync with packages**: When adding, changing, or removing public APIs, options, or plugins in `packages/*`, update `README.md`, `packages/*/README.md`, and `apps/docs/pages/**` to match.
- **Check release status**: Verify the latest published version in `packages/*/package.json` or `CHANGELOG.md` before documenting a feature as available.
- **Mark unreleased features**: If a feature is implemented on a branch or `main` but not yet released in a published version, label it clearly as unreleased (or specify the upcoming version) instead of presenting it as shipped.
- **Remove stale examples**: Do not leave outdated signatures, removed options, or unimplemented placeholders undocumented as current behavior.

```markdown
<!-- ❌ BAD: Presents an unreleased API as shipped in the current release -->

## `defineGlobalStyles`

Use `defineGlobalStyles` to add global resets and `@font-face` rules.

<!-- ✅ GOOD: Reflects release status -->

## `defineGlobalStyles` _(Unreleased)_

> Available on `main`; not yet included in the latest published release.

Use `defineGlobalStyles` to add global resets and `@font-face` rules.
```

## Branch Names

- Name branches `<type>/<short-topic>`, using a Conventional Commits type: `feat/`, `fix/`, `docs/`, `refactor/`, `test/`, `chore/`.
- Do not use a `claude/` prefix, even if the session assigns one. Rename the branch before the first push.
