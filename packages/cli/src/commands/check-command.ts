import { formatDiagnostics, formatDiagnosticsJson } from "@polyph/compiler";
import { ProjectChecker } from "../application/project-checker";
import type { CliCommand, CommandRuntime } from "./command";

export class CheckCommand implements CliCommand {
  readonly name = "check";

  async execute(args: string[], runtime: CommandRuntime): Promise<number> {
    let jsonOutput = false;
    let strict = false;
    let fix = false;
    const targets: string[] = [];

    for (const arg of args) {
      if (arg === "--json") {
        jsonOutput = true;
      } else if (arg === "--strict") {
        strict = true;
      } else if (arg === "--fix") {
        fix = true;
      } else if (arg.startsWith("-")) {
        runtime.stderr(`Unknown option: ${arg}`);
        return 1;
      } else {
        targets.push(arg);
      }
    }

    const { diagnostics, sourceByFile, fileCount, fixedCount } =
      await new ProjectChecker(runtime.fs).check({
        paths: targets.length > 0 ? targets : [runtime.cwd()],
        strict,
        fix,
      });

    if (jsonOutput) {
      runtime.stdout(formatDiagnosticsJson(diagnostics));
    } else {
      if (fixedCount > 0) {
        runtime.stdout(
          `polyph check: fixed ${fixedCount} problem${fixedCount === 1 ? "" : "s"}.`,
        );
      }
      if (diagnostics.length > 0) {
        runtime.stderr(formatDiagnostics(diagnostics, { sourceByFile }));
      } else {
        runtime.stdout(
          `polyph check: ${fileCount} file${fileCount === 1 ? "" : "s"} checked, 0 diagnostics.`,
        );
      }
    }

    return diagnostics.some(({ severity }) => severity === "error") ? 1 : 0;
  }
}
