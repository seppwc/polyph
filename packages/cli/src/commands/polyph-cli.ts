import type { CliCommand, CliRuntime, CommandRuntime } from "./command";

export class PolyphCli {
  private readonly commandMap: ReadonlyMap<string, CliCommand>;

  constructor(
    commands: ReadonlyArray<CliCommand>,
    private readonly defaultRuntime: CommandRuntime,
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
    runtime: CliRuntime = this.defaultRuntime,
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

    return command.execute(args.slice(1), {
      ...runtime,
      fs: runtime.fs ?? this.defaultRuntime.fs,
    });
  }
}
