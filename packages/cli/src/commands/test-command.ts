import { PolyphTestRunner } from "../application/polyph-test-runner";
import type { CliCommand, CommandRuntime } from "./command";
import { TestReportFormatter } from "./test-report-formatter";

export class TestCommand implements CliCommand {
  readonly name = "test";

  constructor(
    private readonly runner: PolyphTestRunner,
    private readonly formatter: TestReportFormatter = new TestReportFormatter(),
  ) {}

  async execute(args: string[], runtime: CommandRuntime): Promise<number> {
    let jsonOutput = false;
    let suggest = false;
    let seed: number | undefined;
    let fuzzRuns: number | undefined;
    const targets: string[] = [];

    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i];
      if (arg === undefined) continue;
      if (arg === "--json") {
        jsonOutput = true;
      } else if (arg === "--suggest") {
        suggest = true;
      } else if (arg === "--seed") {
        const val = Number(args[i + 1]);
        if (!Number.isInteger(val)) {
          runtime.stderr("Invalid --seed value: expected an integer");
          return 1;
        }
        seed = val;
        i += 1;
      } else if (arg === "--fuzz-runs") {
        const val = Number(args[i + 1]);
        if (!Number.isInteger(val) || val <= 0) {
          runtime.stderr(
            "Invalid --fuzz-runs value: expected a positive integer",
          );
          return 1;
        }
        fuzzRuns = val;
        i += 1;
      } else if (arg.startsWith("-")) {
        runtime.stderr(`Unknown option: ${arg}`);
        return 1;
      } else {
        targets.push(arg);
      }
    }

    const report = await this.runner.run({
      targets,
      cwd: runtime.cwd(),
      fs: runtime.fs,
      seed,
      fuzzRuns,
      suggest,
    });

    if (jsonOutput) {
      runtime.stdout(this.formatter.formatJson(report));
    } else if (report.status === "fail") {
      runtime.stderr(this.formatter.formatText(report));
    } else {
      runtime.stdout(this.formatter.formatText(report));
    }

    return report.status === "pass" ? 0 : 1;
  }
}
