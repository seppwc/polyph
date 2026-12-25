import { McpServer } from "../application/mcp-server";
import { createMcpTools, type McpToolDeps } from "../application/mcp-tools";
import type { MessageTransport } from "../domain/ports";
import type { CliCommand, CommandRuntime } from "./command";

export class McpCommand implements CliCommand {
  readonly name = "mcp";

  constructor(
    private readonly version: string,
    private readonly transport: MessageTransport,
    private readonly deps: Omit<McpToolDeps, "fs" | "cwd">,
  ) {}

  async execute(args: string[], runtime: CommandRuntime): Promise<number> {
    if (args.length > 0) {
      runtime.stderr(`Unexpected argument: ${args[0]}`);
      return 1;
    }
    const server = new McpServer(
      this.version,
      createMcpTools({ ...this.deps, fs: runtime.fs, cwd: runtime.cwd() }),
    );
    for await (const line of this.transport.receive()) {
      if (line.trim() === "") continue;
      const response = await server.handle(line);
      if (response) this.transport.send(JSON.stringify(response));
    }
    return 0;
  }
}
