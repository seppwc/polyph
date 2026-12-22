import { DEFAULT_FS_PORT } from "../adapters/node-fs";
import {
  ComponentScaffolder,
  FileAlreadyExistsError,
} from "../application/component-scaffolder";
import { InvalidComponentNameError } from "../domain/scaffold";
import type { CliCommand, CliRuntime } from "./command";

export class NewCommand implements CliCommand {
  readonly name = "new";

  constructor(
    private readonly scaffolder: ComponentScaffolder = new ComponentScaffolder(),
  ) {}

  async execute(args: string[], runtime: CliRuntime): Promise<number> {
    let jsonOutput = false;
    let force = false;
    let dir: string | undefined;
    const positional: string[] = [];

    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i];
      if (arg === undefined) continue;
      if (arg === "--json") {
        jsonOutput = true;
      } else if (arg === "--force" || arg === "-f") {
        force = true;
      } else if (arg === "--dir" || arg === "-d") {
        const nextVal = args[i + 1];
        if (!nextVal || nextVal.startsWith("-")) {
          runtime.stderr("Missing value for --dir");
          return 1;
        }
        dir = nextVal;
        i += 1;
      } else if (arg.startsWith("-")) {
        runtime.stderr(`Unknown option: ${arg}`);
        return 1;
      } else {
        positional.push(arg);
      }
    }

    if (positional.length === 0) {
      runtime.stderr("Missing component name. Usage: polyph new <Name> [options]");
      return 1;
    }

    if (positional.length > 1) {
      runtime.stderr(`Unexpected argument: ${positional[1]}`);
      return 1;
    }

    try {
      const result = await this.scaffolder.scaffold({
        nameOrPath: positional[0]!,
        dir,
        force,
        cwd: runtime.cwd(),
        fs: runtime.fs ?? DEFAULT_FS_PORT,
      });

      if (jsonOutput) {
        runtime.stdout(
          JSON.stringify({
            created: true,
            component: result.componentName,
            file: result.filePath,
          }),
        );
      } else {
        runtime.stdout(
          `Created ${result.relativeFilePath} (${result.componentName})`,
        );
      }
      return 0;
    } catch (err) {
      if (
        err instanceof InvalidComponentNameError ||
        err instanceof FileAlreadyExistsError
      ) {
        runtime.stderr(err.message);
        return 1;
      }
      throw err;
    }
  }
}
