import * as path from "node:path";
import { PolyphDigestGenerator } from "../application/digest-generator";
import {
  AGENTS_FILE,
  DIGEST_FILE,
  mergeAgentsFile,
} from "../domain/agent-files";
import { DigestFormatter, type PolyphDigest } from "../domain/digest";
import type { CliCommand, CommandRuntime } from "./command";

export class DigestCommand implements CliCommand {
  readonly name = "digest";

  constructor(
    private readonly generator: PolyphDigestGenerator,
    private readonly formatter: DigestFormatter = new DigestFormatter(),
  ) {}

  async execute(args: string[], runtime: CommandRuntime): Promise<number> {
    let jsonOutput = false;
    let write = false;
    let forFile: string | undefined;
    const targets: string[] = [];

    for (let index = 0; index < args.length; index += 1) {
      const arg = args[index]!;
      if (arg === "--json") {
        jsonOutput = true;
      } else if (arg === "--write") {
        write = true;
      } else if (arg === "--for") {
        index += 1;
        forFile = args[index];
        if (!forFile || forFile.startsWith("-")) {
          runtime.stderr("Missing file for --for");
          return 1;
        }
      } else if (arg.startsWith("-")) {
        runtime.stderr(`Unknown option: ${arg}`);
        return 1;
      } else {
        targets.push(arg);
      }
    }
    if (write && forFile !== undefined) {
      runtime.stderr("--write describes the whole app; use it without --for");
      return 1;
    }

    const digest = await this.generator.generate({
      targets,
      cwd: runtime.cwd(),
      fs: runtime.fs,
      ...(forFile === undefined ? {} : { forFile }),
    });

    if (write) await this.writeAgentFiles(digest, runtime);
    else if (jsonOutput) runtime.stdout(this.formatter.formatJson(digest));
    else runtime.stdout(this.formatter.formatMarkdown(digest));

    return 0;
  }

  private async writeAgentFiles(
    digest: PolyphDigest,
    { cwd, fs, stdout }: CommandRuntime,
  ): Promise<void> {
    const agentsPath = path.join(cwd(), AGENTS_FILE);
    const entries = await fs.readdir(cwd());
    const existing = entries.some(({ name }) => name === AGENTS_FILE)
      ? await fs.readFile(agentsPath)
      : undefined;
    await fs.writeFile(
      path.join(cwd(), DIGEST_FILE),
      `${this.formatter.formatMarkdown(digest)}\n`,
    );
    await fs.writeFile(agentsPath, mergeAgentsFile(existing));
    stdout(`Wrote ${DIGEST_FILE} and ${AGENTS_FILE}.`);
  }
}
