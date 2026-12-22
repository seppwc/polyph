import { DEFAULT_FS_PORT } from "../adapters/node-fs";
import { PolyphDigestGenerator } from "../application/digest-generator";
import { DigestFormatter } from "../domain/digest";
import type { CliCommand, CliRuntime } from "./command";

export class DigestCommand implements CliCommand {
  readonly name = "digest";

  constructor(
    private readonly generator: PolyphDigestGenerator = new PolyphDigestGenerator(),
    private readonly formatter: DigestFormatter = new DigestFormatter(),
  ) {}

  async execute(args: string[], runtime: CliRuntime): Promise<number> {
    let jsonOutput = false;
    const targets: string[] = [];

    for (const arg of args) {
      if (arg === "--json") {
        jsonOutput = true;
      } else if (arg.startsWith("-")) {
        runtime.stderr(`Unknown option: ${arg}`);
        return 1;
      } else {
        targets.push(arg);
      }
    }

    const digest = await this.generator.generate({
      targets,
      cwd: runtime.cwd(),
      fs: runtime.fs ?? DEFAULT_FS_PORT,
    });

    if (jsonOutput) {
      runtime.stdout(this.formatter.formatJson(digest));
    } else {
      runtime.stdout(this.formatter.formatMarkdown(digest));
    }

    return 0;
  }
}
