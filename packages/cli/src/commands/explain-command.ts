import {
  DIAGNOSTIC_CATALOG,
  explainDiagnostic,
  formatDiagnosticExplanation,
} from "@polyph/compiler";
import type { CliCommand, CommandRuntime } from "./command";

export class ExplainCommand implements CliCommand {
  readonly name = "explain";

  async execute(args: string[], runtime: CommandRuntime): Promise<number> {
    const jsonOutput = args.includes("--json");
    const [code, extra] = args.filter((arg) => arg !== "--json");
    if (extra !== undefined || code?.startsWith("-")) {
      runtime.stderr(`Unexpected argument: ${extra ?? code}`);
      return 1;
    }
    if (code === undefined) {
      runtime.stdout(
        jsonOutput
          ? JSON.stringify(DIAGNOSTIC_CATALOG, null, 2)
          : DIAGNOSTIC_CATALOG.map((entry) => `${entry.code}  ${entry.title}`).join("\n"),
      );
      return 0;
    }

    const entry = explainDiagnostic(code);
    if (!entry) {
      runtime.stderr(
        `Unknown code: ${code}. Run "polyph explain" to list every code.`,
      );
      return 1;
    }
    runtime.stdout(
      jsonOutput
        ? JSON.stringify(entry, null, 2)
        : formatDiagnosticExplanation(entry),
    );
    return 0;
  }
}
