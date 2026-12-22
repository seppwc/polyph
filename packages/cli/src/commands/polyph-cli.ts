import { DEFAULT_FS_PORT } from "../adapters/node-fs";
import { CheckCommand } from "./check-command";
import type { CliCommand, CliRuntime } from "./command";
import { DigestCommand } from "./digest-command";
import { NewCommand } from "./new-command";
import { TestCommand } from "./test-command";

const DEFAULT_CLI_RUNTIME: CliRuntime = {
  stdout: (msg) => console.log(msg),
  stderr: (msg) => console.error(msg),
  cwd: () => process.cwd(),
  fs: DEFAULT_FS_PORT,
};

export class PolyphCli {
  private readonly commandMap: ReadonlyMap<string, CliCommand>;

  constructor(
    commands: ReadonlyArray<CliCommand> = [
      new CheckCommand(),
      new TestCommand(),
      new DigestCommand(),
      new NewCommand(),
    ],
  ) {
    this.commandMap = new Map(commands.map((cmd) => [cmd.name, cmd]));
  }

  getUsageText(): string {
    return `Usage:
  polyph check [paths...] [options]
  polyph test [paths...] [options]
  polyph digest [paths...] [options]
  polyph new <Name> [options]

Options:
  --json           Output results as JSON
  --strict         Treat warnings as errors (check)
  --seed <n>       Deterministic PRNG seed for contract fuzzing (test)
  --fuzz-runs <n>  Number of fuzz sequences per contract (test)
  --dir <path>     Target directory for scaffolded file (new)
  --force          Overwrite existing file (new)
  -h, --help       Show this help message`;
  }

  async run(
    argv: string[],
    runtime: CliRuntime = DEFAULT_CLI_RUNTIME,
  ): Promise<number> {
    const args = [...argv];
    if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
      runtime.stdout(this.getUsageText());
      return 0;
    }

    const commandName = args[0] ?? "";
    const command = this.commandMap.get(commandName);
    if (!command) {
      runtime.stderr(`Unknown command: ${commandName}`);
      runtime.stdout(this.getUsageText());
      return 1;
    }

    return command.execute(args.slice(1), runtime);
  }
}

const defaultCli = new PolyphCli();

export function getUsageText(): string {
  return defaultCli.getUsageText();
}

export function runCli(
  argv: string[],
  runtime: CliRuntime = DEFAULT_CLI_RUNTIME,
): Promise<number> {
  return defaultCli.run(argv, runtime);
}
