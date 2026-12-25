import {
  checkCode,
  createAnalyzer,
  formatDiagnostics,
  formatDiagnosticsJson,
  type PolyphDiagnostic,
} from "@polyph/compiler";
import { PolyphFileCollector } from "../application/file-collector";
import type { CliCommand, CommandRuntime } from "./command";

export class CheckCommand implements CliCommand {
  readonly name = "check";

  async execute(args: string[], runtime: CommandRuntime): Promise<number> {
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

    const fsPort = runtime.fs;
    const searchPaths = targets.length > 0 ? targets : [runtime.cwd()];
    const files = await new PolyphFileCollector(fsPort).collectMany(searchPaths);

    const allDiagnostics: PolyphDiagnostic[] = [];
    const sourceByFile: Record<string, string> = {};

    const sources = await Promise.all(
      files.map(async (fileName) => ({
        fileName,
        code: await fsPort.readFile(fileName),
      })),
    );
    const analyzer = createAnalyzer();
    analyzer.preload(sources);

    for (const { fileName, code } of sources) {
      const result = checkCode(code, fileName, { strict, analyzer });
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
