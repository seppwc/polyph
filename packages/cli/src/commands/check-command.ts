import {
  checkCode,
  formatDiagnostics,
  formatDiagnosticsJson,
  type PolyphDiagnostic,
} from "@polyph/compiler";
import { DEFAULT_FS_PORT, PolyphFileCollector } from "../adapters/node-fs";
import type { CliCommand, CliRuntime } from "./command";

export class CheckCommand implements CliCommand {
  readonly name = "check";

  async execute(args: string[], runtime: CliRuntime): Promise<number> {
    let jsonOutput = false;
    let strict = false;
    const targets: string[] = [];

    for (const arg of args) {
      if (arg === "--json") {
        jsonOutput = true;
      } else if (arg === "--strict") {
        strict = true;
      } else if (arg.startsWith("-")) {
        runtime.stderr(`Unknown option: ${arg}`);
        return 1;
      } else {
        targets.push(arg);
      }
    }

    const fsPort = runtime.fs ?? DEFAULT_FS_PORT;
    const searchPaths = targets.length > 0 ? targets : [runtime.cwd()];
    const files = await new PolyphFileCollector(fsPort).collectMany(searchPaths);

    const allDiagnostics: PolyphDiagnostic[] = [];
    const sourceByFile: Record<string, string> = {};

    for (const file of files) {
      const code = await fsPort.readFile(file);
      const result = checkCode(code, file, { strict });
      if (result.diagnostics.length > 0) {
        sourceByFile[result.file] = code;
        allDiagnostics.push(...result.diagnostics);
      }
    }

    if (jsonOutput) {
      runtime.stdout(formatDiagnosticsJson(allDiagnostics));
    } else if (allDiagnostics.length > 0) {
      runtime.stderr(formatDiagnostics(allDiagnostics, { sourceByFile }));
    } else {
      runtime.stdout(
        `polyph check: ${files.length} file${files.length === 1 ? "" : "s"} checked, 0 diagnostics.`,
      );
    }

    const hasErrors = allDiagnostics.some((d) => d.severity === "error");
    return hasErrors ? 1 : 0;
  }
}
