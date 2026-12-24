import type {
  AppSnapshot,
  AppTraceEvent,
  EventPayloadSchema,
} from "polyph";
import type {
  FuzzableComponent,
  FuzzOptions,
  FuzzResult,
  FuzzStep,
  SequenceRunner,
} from "./types";

const DEFAULT_SEED = 1337;
const DEFAULT_FUZZ_RUNS = 25;
const DEFAULT_MAX_STEPS = 15;
const SAMPLE_STRINGS = ["", "a", "test", "hello"] as const;
const SAMPLE_NUMBERS = [0, 1, -1, 42] as const;
const SAMPLE_INTS = [0, 1, -1, 7] as const;

type SchemaAstNode =
  | { readonly kind: "string" }
  | { readonly kind: "number" }
  | { readonly kind: "int" }
  | { readonly kind: "boolean" }
  | { readonly kind: "date" }
  | { readonly kind: "array"; readonly element: SchemaAstNode }
  | {
      readonly kind: "object";
      readonly shape: Readonly<Record<string, SchemaAstNode>>;
    }
  | { readonly kind: "union"; readonly options: ReadonlyArray<SchemaAstNode> }
  | { readonly kind: "optional"; readonly inner: SchemaAstNode }
  | {
      readonly kind: "default";
      readonly inner: SchemaAstNode;
      readonly defaultValue: unknown;
    }
  | { readonly kind: "event"; readonly payload: SchemaAstNode | null };

function generateFromAst(ast: SchemaAstNode, rand: () => number): unknown {
  switch (ast.kind) {
    case "string": {
      const idx = Math.floor(rand() * (SAMPLE_STRINGS.length + 1));
      return idx < SAMPLE_STRINGS.length
        ? SAMPLE_STRINGS[idx]
        : `fuzz-${Math.floor(rand() * 100)}`;
    }
    case "number": {
      const idx = Math.floor(rand() * (SAMPLE_NUMBERS.length + 1));
      return idx < SAMPLE_NUMBERS.length
        ? SAMPLE_NUMBERS[idx]
        : Math.round(rand() * 1000) / 10;
    }
    case "int": {
      const idx = Math.floor(rand() * (SAMPLE_INTS.length + 1));
      return idx < SAMPLE_INTS.length
        ? SAMPLE_INTS[idx]
        : Math.floor(rand() * 100);
    }
    case "boolean":
      return rand() < 0.5;
    case "date":
      return new Date(1_700_000_000_000 + Math.floor(rand() * 100_000_000));
    case "array": {
      const len = Math.floor(rand() * 3);
      return Array.from({ length: len }, () =>
        generateFromAst(ast.element, rand),
      );
    }
    case "object": {
      const result: Record<string, unknown> = {};
      for (const [key, fieldAst] of Object.entries(ast.shape)) {
        result[key] = generateFromAst(fieldAst, rand);
      }
      return result;
    }
    case "union": {
      if (ast.options.length === 0) return undefined;
      const picked = ast.options[Math.floor(rand() * ast.options.length)];
      return picked ? generateFromAst(picked, rand) : undefined;
    }
    case "optional":
      return rand() < 0.25 ? undefined : generateFromAst(ast.inner, rand);
    case "default":
      return rand() < 0.25 ? undefined : generateFromAst(ast.inner, rand);
    case "event":
      return ast.payload ? generateFromAst(ast.payload, rand) : undefined;
  }
}

export function generatePayloadFromSchema(
  schema: EventPayloadSchema | undefined,
  rand: () => number,
): unknown {
  if (!schema) return undefined;
  const ast = (schema as { readonly ast?: SchemaAstNode }).ast;
  if (!ast) return undefined;
  return generateFromAst(ast, rand);
}

export function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ContractFuzzer {
  findViolation(
    comp: Pick<FuzzableComponent, "contract">,
    snap: AppSnapshot,
  ): { readonly index: number } | null {
    const neverList = comp.contract?.never;
    if (!neverList || neverList.length === 0) return null;
    for (let i = 0; i < neverList.length; i += 1) {
      const predicate = neverList[i];
      if (predicate && predicate(snap)) {
        return { index: i };
      }
    }
    return null;
  }

  async shrink(
    failingSequence: ReadonlyArray<FuzzStep>,
    runSequence: SequenceRunner,
  ): Promise<{
    readonly minimal: ReadonlyArray<FuzzStep>;
    readonly violationIndex: number;
    readonly eventLog: ReadonlyArray<AppTraceEvent>;
    readonly snapshot: AppSnapshot;
  }> {
    let current = [...failingSequence];
    let currentResult = await runSequence(current);

    let improved = true;
    while (improved && current.length > 0) {
      improved = false;
      for (let i = 0; i < current.length; i += 1) {
        const candidate = [...current.slice(0, i), ...current.slice(i + 1)];
        const res = await runSequence(candidate);
        if (res.violationIndex !== null) {
          current = candidate;
          currentResult = res;
          improved = true;
          break;
        }
      }
    }

    return {
      minimal: current,
      violationIndex: currentResult.violationIndex ?? 0,
      eventLog: currentResult.eventLog,
      snapshot: currentResult.snapshot,
    };
  }

  async fuzz(
    comp: FuzzableComponent,
    runSequence: SequenceRunner,
    options: FuzzOptions = {},
  ): Promise<FuzzResult> {
    const neverList = comp.contract?.never;
    if (!neverList || neverList.length === 0) {
      return { passed: true };
    }

    const initialCheck = await runSequence([]);
    if (initialCheck.violationIndex !== null) {
      return {
        passed: false,
        failingExpectation: {
          kind: "contract",
          message: `Component "${comp.displayName}" violated contract.never[${initialCheck.violationIndex}] on initial mount.`,
          counterexample: [],
          actual: initialCheck.snapshot,
        },
        eventLog: initialCheck.eventLog,
      };
    }

    const events = comp.events
      ? Object.keys(comp.events)
      : (comp.stateEvents ?? []);
    if (events.length === 0) {
      return { passed: true };
    }

    const seed = options.seed ?? DEFAULT_SEED;
    const fuzzRuns = options.fuzzRuns ?? DEFAULT_FUZZ_RUNS;
    const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;
    const rand = createPrng(seed);

    for (let run = 0; run < fuzzRuns; run += 1) {
      const seqLen = Math.max(1, Math.floor(rand() * maxSteps) + 1);
      const seq: FuzzStep[] = [];
      for (let step = 0; step < seqLen; step += 1) {
        const ev = events[Math.floor(rand() * events.length)];
        if (ev !== undefined) {
          const schema = comp.events?.[ev];
          if (schema !== undefined && schema !== null) {
            seq.push({
              event: ev,
              payload: generatePayloadFromSchema(schema, rand),
            });
          } else {
            seq.push({ event: ev });
          }
        }
      }

      const res = await runSequence(seq);
      if (res.violationIndex !== null) {
        const shrunk = await this.shrink(seq, runSequence);
        return {
          passed: false,
          failingExpectation: {
            kind: "contract",
            message: `Component "${comp.displayName}" violated contract.never[${shrunk.violationIndex}] after ${shrunk.minimal.length} event(s).`,
            counterexample: shrunk.minimal,
            actual: shrunk.snapshot,
          },
          eventLog: shrunk.eventLog,
        };
      }
    }

    return { passed: true };
  }
}

const defaultFuzzer = new ContractFuzzer();

export function findContractViolation(
  comp: Pick<FuzzableComponent, "contract">,
  snap: AppSnapshot,
): { readonly index: number } | null {
  return defaultFuzzer.findViolation(comp, snap);
}

export function shrinkCounterexample(
  failingSequence: ReadonlyArray<FuzzStep>,
  runSequence: SequenceRunner,
) {
  return defaultFuzzer.shrink(failingSequence, runSequence);
}

export function fuzzComponentContract(
  comp: FuzzableComponent,
  runSequence: SequenceRunner,
  options: FuzzOptions = {},
): Promise<FuzzResult> {
  return defaultFuzzer.fuzz(comp, runSequence, options);
}
