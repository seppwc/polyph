import type * as CoreModule from "polyph";
import type {
  AppSnapshot,
  AppTraceEvent,
  ComponentExample,
  MountedApp,
  PolyphComponent,
} from "polyph";
import type {
  DomStepperPort,
  MockRuntimeFactoryPort,
} from "../domain/ports";
import type { ExpectationEvaluator } from "../domain/expectations";
import type { ContractFuzzer } from "../domain/fuzzer";
import { MockValidationError, type MockPolicy } from "../domain/mock-policy";
import type { TestCaseResult } from "../domain/types";

export type TestableComponent = PolyphComponent<Record<string, never>>;

/** Watches what the app goes through while an example runs. */
export interface ExampleObserver {
  record(snapshot: AppSnapshot, log: ReadonlyArray<AppTraceEvent>): void;
}

const SETTLE_TURNS = 3;

/**
 * Lets mocked requests, and the refetches and transitions they cause, finish.
 * Bounded, so an example whose mock never resolves can still assert on loading.
 */
async function settle(app: MountedApp): Promise<void> {
  for (let turn = 0; turn < SETTLE_TURNS; turn += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await app.flush();
  }
}

export class ExampleRunner {
  constructor(
    private readonly mockPolicy: MockPolicy,
    private readonly mockRuntimeFactory: MockRuntimeFactoryPort,
    private readonly expectations: ExpectationEvaluator,
    private readonly stepper: DomStepperPort,
    private readonly fuzzer: ContractFuzzer,
  ) {}

  async run(
    file: string,
    comp: TestableComponent,
    example: ComponentExample<Record<string, never>>,
    index: number,
    coreMod: typeof CoreModule,
    observer: ExampleObserver,
  ): Promise<TestCaseResult> {
    const exampleName = example.name ?? `example[${index}]`;
    const start = Date.now();

    const vocabErr = this.expectations.validateVocabulary(example.expect);
    if (vocabErr) {
      return {
        file,
        component: comp.displayName,
        kind: "example",
        name: exampleName,
        status: "fail",
        failingExpectation: vocabErr,
        eventLog: [],
        durationMs: Date.now() - start,
      };
    }

    let mocks;
    try {
      mocks = this.mockPolicy.validate(example.mocks);
    } catch (err) {
      const codeStr = err instanceof MockValidationError ? err.code : "POLYPH550";
      return {
        file,
        component: comp.displayName,
        kind: "example",
        name: exampleName,
        status: "fail",
        failingExpectation: {
          kind: "schema",
          code: codeStr,
          message: err instanceof Error ? err.message : String(err),
          expected:
            err instanceof MockValidationError ? err.expected : undefined,
          actual: err instanceof MockValidationError ? err.actual : undefined,
        },
        eventLog: [],
        durationMs: Date.now() - start,
      };
    }

    const mocked = this.mockRuntimeFactory.create(mocks, coreMod);
    const prevCache = coreMod.getDefaultQueryCache();
    coreMod.setDefaultQueryCache(mocked.queryCache);

    let app: MountedApp | null = null;
    try {
      app = coreMod.mount(
        () => comp((example.props ?? {}) as Record<string, never>),
        {
          stores: example.stores,
          queryCache: mocked.queryCache,
        },
      );

      observer.record(app.snapshot(), app.log());
      await settle(app);

      let snap = app.snapshot();
      observer.record(snap, app.log());

      let contractFail = this.fuzzer.findViolation(comp, snap);
      if (!contractFail && example.steps) {
        for (const step of example.steps) {
          await this.stepper.execute(app, step, coreMod);
          await settle(app);
          snap = app.snapshot();
          observer.record(snap, app.log());
          contractFail = this.fuzzer.findViolation(comp, snap);
          if (contractFail) break;
        }
      }

      if (contractFail) {
        return {
          file,
          component: comp.displayName,
          kind: "example",
          name: exampleName,
          status: "fail",
          failingExpectation: {
            kind: "contract",
            message: `Component "${comp.displayName}" violated contract.never[${contractFail.index}] during example "${exampleName}".`,
            actual: snap,
          },
          eventLog: app.log(),
          durationMs: Date.now() - start,
        };
      }

      const firstSchemaErr = mocked.getSchemaErrors()[0];
      if (firstSchemaErr) {
        return {
          file,
          component: comp.displayName,
          kind: "example",
          name: exampleName,
          status: "fail",
          failingExpectation: {
            kind: "schema",
            code: firstSchemaErr.code,
            message: firstSchemaErr.message,
            expected: firstSchemaErr.expected,
            actual: firstSchemaErr.actual,
          },
          eventLog: app.log(),
          durationMs: Date.now() - start,
        };
      }

      const failing = this.expectations.evaluate(example.expect, snap);
      if (failing) {
        return {
          file,
          component: comp.displayName,
          kind: "example",
          name: exampleName,
          status: "fail",
          failingExpectation: failing,
          eventLog: app.log(),
          durationMs: Date.now() - start,
        };
      }

      return {
        file,
        component: comp.displayName,
        kind: "example",
        name: exampleName,
        status: "pass",
        durationMs: Date.now() - start,
      };
    } catch (err) {
      const isMockErr = err instanceof MockValidationError;
      return {
        file,
        component: comp.displayName,
        kind: "example",
        name: exampleName,
        status: "fail",
        failingExpectation: {
          kind: isMockErr ? "schema" : "runtime",
          code: isMockErr ? err.code : undefined,
          message: err instanceof Error ? err.message : String(err),
          expected: isMockErr ? err.expected : undefined,
          actual: isMockErr ? err.actual : undefined,
        },
        eventLog: app ? app.log() : [],
        durationMs: Date.now() - start,
      };
    } finally {
      app?.unmount();
      coreMod.setDefaultQueryCache(prevCache);
      mocked.restore();
    }
  }
}
