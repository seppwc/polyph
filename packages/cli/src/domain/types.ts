import type { ExampleSuggestion } from "./example-suggester";
import type { MachineCoverage } from "./machine-coverage";
import type {
  AppSnapshot,
  AppTraceEvent,
  ComponentContract,
  ComponentExample,
  EventsSchemaMap,
} from "polyph";

export type FailingExpectationKind =
  | "state"
  | "ctx"
  | "emitted"
  | "a11y"
  | "contract"
  | "schema"
  | "diagnostics"
  | "expect-vocabulary"
  | "runtime";

export interface FailingExpectation {
  readonly kind: FailingExpectationKind;
  readonly message: string;
  readonly expected?: unknown;
  readonly actual?: unknown;
  readonly code?: string;
  readonly counterexample?: ReadonlyArray<FuzzStep>;
}

export interface TestCaseResult {
  readonly file: string;
  readonly component: string;
  readonly kind: "example" | "contract" | "coverage" | "compiler" | "module";
  readonly name: string;
  readonly status: "pass" | "fail";
  readonly failingExpectation?: FailingExpectation;
  readonly eventLog?: ReadonlyArray<AppTraceEvent>;
  readonly durationMs: number;
}

export interface PolyphTestSummary {
  readonly files: number;
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
}

export interface PolyphTestReport {
  readonly status: "pass" | "fail";
  readonly summary: PolyphTestSummary;
  readonly results: ReadonlyArray<TestCaseResult>;
  /** States and transitions that no example goes through, per component. */
  readonly machineCoverage: ReadonlyArray<MachineCoverage>;
  /** Drafted examples, when asked for. */
  readonly suggestions?: ReadonlyArray<ExampleSuggestion>;
}

export interface FuzzStep {
  readonly event: string;
  readonly payload?: unknown;
}

export interface SequenceOutcome {
  readonly violationIndex: number | null;
  readonly eventLog: ReadonlyArray<AppTraceEvent>;
  readonly snapshot: AppSnapshot;
}

export type SequenceRunner = (
  sequence: ReadonlyArray<FuzzStep>,
) => Promise<SequenceOutcome>;

export interface FuzzOptions {
  readonly seed?: number;
  readonly fuzzRuns?: number;
  readonly maxSteps?: number;
}

export interface FuzzResult {
  readonly passed: boolean;
  readonly failingExpectation?: FailingExpectation;
  readonly eventLog?: ReadonlyArray<AppTraceEvent>;
}

export interface FuzzableComponent {
  readonly displayName: string;
  readonly contract?: ComponentContract;
  readonly events?: EventsSchemaMap;
  readonly stateEvents?: ReadonlyArray<string>;
  readonly examples?: ReadonlyArray<ComponentExample<Record<string, never>>>;
}
