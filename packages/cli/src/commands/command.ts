import type { FileSystemPort } from "../domain/ports";

export interface CliRuntime {
  readonly stdout: (message: string) => void;
  readonly stderr: (message: string) => void;
  readonly cwd: () => string;
  readonly fs?: FileSystemPort;
}

/** The runtime commands receive, with every default filled in. */
export type CommandRuntime = Required<CliRuntime>;

export interface CliCommand {
  readonly name: string;
  execute(args: string[], runtime: CommandRuntime): Promise<number>;
}
