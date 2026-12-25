import { createRequire } from "node:module";
import * as path from "node:path";
import type * as CoreModule from "polyph";
import type { PolyphAnalyzer } from "@polyph/compiler";
import { polyph } from "@polyph/compiler/vite";
import { createServer, type ViteDevServer } from "vite";
import type { PolyphModuleLoader } from "../domain/ports";

export class ViteModuleLoader implements PolyphModuleLoader {
  private constructor(
    private readonly server: ViteDevServer,
    readonly core: typeof CoreModule,
  ) {}

  private static resolvePolyphAliases(): Record<string, string> {
    const req = createRequire(import.meta.url);
    const aliases: Record<string, string> = {};
    try {
      const distDir = path.dirname(req.resolve("polyph"));
      aliases["polyph/dom"] = path.join(distDir, "dom.mjs");
      aliases["polyph"] = path.join(distDir, "index.mjs");
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err
          ? (err as { code?: unknown }).code
          : undefined;
      if (code !== "MODULE_NOT_FOUND" && code !== "ERR_MODULE_NOT_FOUND") {
        throw err;
      }
    }
    return aliases;
  }

  static async create(
    rootDir: string,
    analyzer?: PolyphAnalyzer,
  ): Promise<ViteModuleLoader> {
    const aliases = ViteModuleLoader.resolvePolyphAliases();
    const server: ViteDevServer = await createServer({
      root: rootDir,
      plugins: [polyph({ failOnError: false, analyzer })],
      resolve: {
        conditions: ["browser", "development"],
        alias: aliases,
      },
      ssr: {
        noExternal: ["solid-js", "polyph"],
        resolve: {
          conditions: ["browser", "development"],
          externalConditions: ["browser", "development"],
        },
      },
      server: {
        middlewareMode: true,
        fs: {
          strict: false,
        },
      },
      appType: "custom",
      optimizeDeps: { noDiscovery: true },
      logLevel: "silent",
    });

    const core = (await server.ssrLoadModule(
      aliases["polyph"] ?? "polyph",
    )) as typeof CoreModule;

    return new ViteModuleLoader(server, core);
  }

  async loadModule(filePath: string): Promise<Record<string, unknown>> {
    const abs = path.resolve(filePath);
    return (await this.server.ssrLoadModule(abs)) as Record<string, unknown>;
  }

  async close(): Promise<void> {
    await this.server.close();
  }
}
