import { checkCode, type PolyphDiagnostic } from "@polyph/compiler";
import { DomStepper } from "../adapters/dom-stepper";
import { HappyDomEnvironment } from "../adapters/happy-dom-env";
import { MockedRuntimeFactory } from "../adapters/mocked-runtime";
import { DEFAULT_FS_PORT, PolyphFileCollector } from "../adapters/node-fs";
import { ViteModuleLoader } from "../adapters/vite-module-loader";
import { QueryCoverageTracker } from "../domain/coverage";
import { ExpectationEvaluator } from "../domain/expectations";
import { ContractFuzzer } from "../domain/fuzzer";
import { MockPolicy } from "../domain/mock-policy";
import type {
  DomEnvironmentPort,
  DomStepperPort,
  FileSystemPort,
  MockRuntimeFactoryPort,
  PolyphModuleLoader,
} from "../domain/ports";
import type { PolyphTestReport, TestCaseResult } from "../domain/types";
import { ExampleRunner, type TestableComponent } from "./example-runner";
import { FuzzSequenceRunnerFactory } from "./fuzz-sequence-runner";

export interface RunTestsOptions {
  readonly targets?: ReadonlyArray<string>;
  readonly cwd?: string;
  readonly fs?: FileSystemPort;
  readonly seed?: number;
  readonly fuzzRuns?: number;
}

export interface PolyphTestRunnerDeps {
  readonly fs?: FileSystemPort;
  readonly mockPolicy?: MockPolicy;
  readonly mockRuntimeFactory?: MockRuntimeFactoryPort;
  readonly expectations?: ExpectationEvaluator;
  readonly stepper?: DomStepperPort;
  readonly fuzzer?: ContractFuzzer;
  readonly domEnv?: DomEnvironmentPort;
  readonly createLoader?: (rootDir: string) => Promise<PolyphModuleLoader>;
}

export class PolyphTestRunner {
  private readonly defaultFs: FileSystemPort;
  private readonly fuzzer: ContractFuzzer;
  private readonly domEnv: DomEnvironmentPort;
  private readonly createLoader: (rootDir: string) => Promise<PolyphModuleLoader>;
  private readonly exampleRunner: ExampleRunner;
  private readonly fuzzRunnerFactory: FuzzSequenceRunnerFactory;

  constructor(deps: PolyphTestRunnerDeps = {}) {
    this.defaultFs = deps.fs ?? DEFAULT_FS_PORT;
    const mockPolicy = deps.mockPolicy ?? new MockPolicy();
    const mockRuntimeFactory =
      deps.mockRuntimeFactory ?? new MockedRuntimeFactory();
    const expectations = deps.expectations ?? new ExpectationEvaluator();
    const stepper = deps.stepper ?? new DomStepper();
    this.fuzzer = deps.fuzzer ?? new ContractFuzzer();
    this.domEnv = deps.domEnv ?? new HappyDomEnvironment();
    this.createLoader =
      deps.createLoader ?? ((rootDir) => ViteModuleLoader.create(rootDir));

    this.exampleRunner = new ExampleRunner(
      mockPolicy,
      mockRuntimeFactory,
      expectations,
      stepper,
      this.fuzzer,
    );
    this.fuzzRunnerFactory = new FuzzSequenceRunnerFactory(
      mockPolicy,
      mockRuntimeFactory,
      this.fuzzer,
    );
  }

  private isPolyphComponent(val: unknown): val is TestableComponent {
    return (
      typeof val === "function" &&
      typeof (val as { displayName?: unknown }).displayName === "string"
    );
  }

  private splitDiagnostics(diagnostics: ReadonlyArray<PolyphDiagnostic>): {
    readonly blockingErrors: PolyphDiagnostic[];
    readonly coverageDiags: PolyphDiagnostic[];
  } {
    const blockingErrors: PolyphDiagnostic[] = [];
    const coverageDiags: PolyphDiagnostic[] = [];
    for (const diag of diagnostics) {
      if (diag.code === "POLYPH540") {
        coverageDiags.push(diag);
      } else if (diag.severity === "error") {
        blockingErrors.push(diag);
      }
    }
    return { blockingErrors, coverageDiags };
  }

  async run(options: RunTestsOptions = {}): Promise<PolyphTestReport> {
    const cwd = options.cwd ?? process.cwd();
    const fsPort = options.fs ?? this.defaultFs;
    const searchPaths =
      options.targets && options.targets.length > 0 ? options.targets : [cwd];
    const files = await new PolyphFileCollector(fsPort).collectMany(searchPaths);

    const releaseDom = this.domEnv.acquire();
    const loader = await this.createLoader(cwd);
    const results: TestCaseResult[] = [];

    try {
      const coreMod = loader.core;

      for (const file of files) {
        const code = await fsPort.readFile(file);
        const strictRes = checkCode(code, file, { strict: true });
        const { blockingErrors, coverageDiags } = this.splitDiagnostics(
          strictRes.diagnostics,
        );

        const firstErr = blockingErrors[0];
        if (firstErr) {
          results.push({
            file,
            component: "*",
            kind: "compiler",
            name: "compiler check",
            status: "fail",
            failingExpectation: {
              kind: "diagnostics",
              code: firstErr.code,
              message: firstErr.message,
              actual: blockingErrors,
            },
            durationMs: 0,
          });
          continue;
        }

        const mod = await loader.loadModule(file);
        const components = Object.values(mod).filter((val) =>
          this.isPolyphComponent(val),
        );

        for (const comp of components) {
          const examples = comp.examples ?? [];
          const coverage = new QueryCoverageTracker();

          for (let idx = 0; idx < examples.length; idx += 1) {
            const example = examples[idx];
            if (!example) continue;
            const result = await this.exampleRunner.run(
              file,
              comp,
              example,
              idx,
              coreMod,
              coverage,
            );
            results.push(result);
          }

          results.push(
            ...coverage.evaluate(
              file,
              comp.displayName,
              examples.length,
              coverageDiags,
            ),
          );

          if (comp.contract?.never && comp.contract.never.length > 0) {
            const start = Date.now();
            const sequenceRunner = this.fuzzRunnerFactory.create(comp, coreMod);
            const fuzzRes = await this.fuzzer.fuzz(comp, sequenceRunner, {
              seed: options.seed,
              fuzzRuns: options.fuzzRuns,
            });
            results.push({
              file,
              component: comp.displayName,
              kind: "contract",
              name: "contract.never fuzzing",
              status: fuzzRes.passed ? "pass" : "fail",
              ...(fuzzRes.failingExpectation
                ? { failingExpectation: fuzzRes.failingExpectation }
                : {}),
              ...(fuzzRes.eventLog ? { eventLog: fuzzRes.eventLog } : {}),
              durationMs: Date.now() - start,
            });
          }
        }
      }
    } finally {
      await loader.close();
      releaseDom();
    }

    const passed = results.filter((r) => r.status === "pass").length;
    const failed = results.filter((r) => r.status === "fail").length;

    return {
      status: failed > 0 ? "fail" : "pass",
      summary: {
        files: files.length,
        total: results.length,
        passed,
        failed,
      },
      results,
    };
  }
}

const defaultRunner = new PolyphTestRunner();

export function runPolyphTests(
  options: RunTestsOptions = {},
): Promise<PolyphTestReport> {
  return defaultRunner.run(options);
}
