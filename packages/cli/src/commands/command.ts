import type { FileSystemPort } from "../domain/ports";

export interface CliRuntime {
  readonly stdout: (message: string) => void;
  readonly stderr: (message: string) => void;
  readonly cwd: () => string;
  readonly fs?: FileSystemPort;
}

export interface CliCommand {
  readonly name: string;
  execute(args: string[], runtime: CliRuntime): Promise<number>;
}
