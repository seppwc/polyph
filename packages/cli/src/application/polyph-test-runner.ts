import {
  checkCode,
  createAnalyzer,
  type PolyphAnalyzer,
  type PolyphDiagnostic,
} from "@polyph/compiler";
import type * as CoreModule from "polyph";
import { QueryCoverageTracker } from "../domain/coverage";
import type { ExpectationEvaluator } from "../domain/expectations";
import type { ContractFuzzer } from "../domain/fuzzer";
import type { MockPolicy } from "../domain/mock-policy";
import type {
  DomEnvironmentPort,
  DomStepperPort,
  FileSystemPort,
  MockRuntimeFactoryPort,
  PolyphModuleLoader,
} from "../domain/ports";
import type {
  FailingExpectation,
  FuzzOptions,
  PolyphTestReport,
  TestCaseResult,
} from "../domain/types";
import { ExampleRunner, type TestableComponent } from "./example-runner";
import { PolyphFileCollector } from "./file-collector";
import { FuzzSequenceRunnerFactory } from "./fuzz-sequence-runner";

export interface RunTestsOptions {
  readonly targets?: ReadonlyArray<string>;
  readonly cwd?: string;
  readonly fs?: FileSystemPort;
  readonly seed?: number;
  readonly fuzzRuns?: number;
}

export interface PolyphTestRunnerDeps {
  readonly fs: FileSystemPort;
  readonly mockPolicy: MockPolicy;
  readonly mockRuntimeFactory: MockRuntimeFactoryPort;
  readonly expectations: ExpectationEvaluator;
  readonly stepper: DomStepperPort;
  readonly fuzzer: ContractFuzzer;
  readonly domEnv: DomEnvironmentPort;
  readonly createLoader: (
    rootDir: string,
    analyzer: PolyphAnalyzer,
  ) => Promise<PolyphModuleLoader>;
}

function isPolyphComponent(value: unknown): value is TestableComponent {
  return (
    typeof value === "function" &&
    typeof (value as { displayName?: unknown }).displayName === "string"
  );
}

function toRuntimeFailure(error: unknown): FailingExpectation {
  return {
    kind: "runtime",
    message: error instanceof Error ? error.message : String(error),
  };
}

function splitDiagnostics(diagnostics: ReadonlyArray<PolyphDiagnostic>): {
  readonly blockingErrors: PolyphDiagnostic[];
  readonly coverageDiags: PolyphDiagnostic[];
} {
  return {
    blockingErrors: diagnostics.filter(
      ({ code, severity }) => code !== "POLYPH540" && severity === "error",
    ),
    coverageDiags: diagnostics.filter(({ code }) => code === "POLYPH540"),
  };
}

export class PolyphTestRunner {
  private readonly exampleRunner: ExampleRunner;
  private readonly fuzzRunnerFactory: FuzzSequenceRunnerFactory;

  constructor(private readonly deps: PolyphTestRunnerDeps) {
    this.exampleRunner = new ExampleRunner(
      deps.mockPolicy,
      deps.mockRuntimeFactory,
      deps.expectations,
      deps.stepper,
      deps.fuzzer,
    );
    this.fuzzRunnerFactory = new FuzzSequenceRunnerFactory(
      deps.mockPolicy,
      deps.mockRuntimeFactory,
      deps.fuzzer,
    );
  }

  async run(options: RunTestsOptions = {}): Promise<PolyphTestReport> {
    const cwd = options.cwd ?? process.cwd();
    const fsPort = options.fs ?? this.deps.fs;
    const searchPaths =
      options.targets && options.targets.length > 0 ? options.targets : [cwd];
    const files = await new PolyphFileCollector(fsPort).collectMany(searchPaths);
    const sources = await Promise.all(
      files.map(async (fileName) => ({
        fileName,
        code: await fsPort.readFile(fileName),
      })),
    );
    const analyzer = createAnalyzer();
    analyzer.preload(sources);

    const results: TestCaseResult[] = [];
    const releaseDom = this.deps.domEnv.acquire();
    try {
      const loader = await this.deps.createLoader(cwd, analyzer);
      try {
        for (const { fileName, code } of sources) {
          results.push(
            ...(await this.testFile(fileName, code, loader, analyzer, options)),
          );
        }
      } finally {
        await loader.close();
      }
    } finally {
      releaseDom();
    }

    const failed = results.filter(({ status }) => status === "fail").length;
    return {
      status: failed > 0 ? "fail" : "pass",
      summary: {
        files: files.length,
        total: results.length,
        passed: results.length - failed,
        failed,
      },
      results,
    };
  }

  private async testFile(
    file: string,
    code: string,
    loader: PolyphModuleLoader,
    analyzer: PolyphAnalyzer,
    fuzzOptions: FuzzOptions,
  ): Promise<TestCaseResult[]> {
    const { diagnostics } = checkCode(code, file, { strict: true, analyzer });
    const { blockingErrors, coverageDiags } = splitDiagnostics(diagnostics);

    const firstError = blockingErrors[0];
    if (firstError) {
      return [
        {
          file,
          component: "*",
          kind: "compiler",
          name: "compiler check",
          status: "fail",
          failingExpectation: {
            kind: "diagnostics",
            code: firstError.code,
            message: firstError.message,
            actual: blockingErrors,
          },
          durationMs: 0,
        },
      ];
    }

    const start = Date.now();
    let moduleExports: Record<string, unknown>;
    try {
      moduleExports = await loader.loadModule(file);
    } catch (error) {
      return [
        {
          file,
          component: "*",
          kind: "module",
          name: "module load",
          status: "fail",
          failingExpectation: toRuntimeFailure(error),
          durationMs: Date.now() - start,
        },
      ];
    }

    const results: TestCaseResult[] = [];
    for (const comp of Object.values(moduleExports).filter(isPolyphComponent)) {
      results.push(
        ...(await this.runExamples(file, comp, loader.core, coverageDiags)),
      );
      if (comp.contract?.never && comp.contract.never.length > 0) {
        results.push(
          await this.fuzzContract(file, comp, loader.core, fuzzOptions),
        );
      }
    }
    return results;
  }

  private async runExamples(
    file: string,
    comp: TestableComponent,
    coreMod: typeof CoreModule,
    coverageDiags: ReadonlyArray<PolyphDiagnostic>,
  ): Promise<TestCaseResult[]> {
    const examples = comp.examples ?? [];
    const coverage = new QueryCoverageTracker();
    const results: TestCaseResult[] = [];
    for (const [index, example] of examples.entries()) {
      results.push(
        await this.exampleRunner.run(
          file,
          comp,
          example,
          index,
          coreMod,
          coverage,
        ),
      );
    }
    return [
      ...results,
      ...coverage.evaluate(
        file,
        comp.displayName,
        examples.length,
        coverageDiags,
      ),
    ];
  }

  private async fuzzContract(
    file: string,
    comp: TestableComponent,
    coreMod: typeof CoreModule,
    { seed, fuzzRuns }: FuzzOptions,
  ): Promise<TestCaseResult> {
    const start = Date.now();
    const outcome = await this.deps.fuzzer
      .fuzz(comp, this.fuzzRunnerFactory.create(comp, coreMod), {
        seed,
        fuzzRuns,
      })
      .catch((error: unknown) => ({
        passed: false,
        failingExpectation: toRuntimeFailure(error),
        eventLog: undefined,
      }));
    return {
      file,
      component: comp.displayName,
      kind: "contract",
      name: "contract.never fuzzing",
      status: outcome.passed ? "pass" : "fail",
      ...(outcome.failingExpectation
        ? { failingExpectation: outcome.failingExpectation }
        : {}),
      ...(outcome.eventLog ? { eventLog: outcome.eventLog } : {}),
      durationMs: Date.now() - start,
    };
  }
}
