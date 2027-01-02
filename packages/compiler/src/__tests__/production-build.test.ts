import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { build, createServer, type InlineConfig, type Rollup } from "vite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { polyph } from "../vite";

const CORE_DIST = path.resolve(__dirname, "../../../core/dist");

const HELLO = `import { component, t } from "polyph";
import { sampleName } from "./samples";
export const Hello = component("Hello", {
  props: { name: t.string() },
  view: ({ props }) => <p>Hello {props.name}</p>,
  examples: [{ name: "greets", props: { name: sampleName }, expect: { state: null } }],
});
`;

describe("production builds", () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.realpath(
      await fs.mkdtemp(path.join(os.tmpdir(), "polyph-build-")),
    );
    await write("Hello.polyph.tsx", HELLO);
    await write("samples.ts", 'console.log("samples loaded");\nexport const sampleName = "Ann";');
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await fs.rm(root, { recursive: true, force: true });
  });

  it("leaves out examples and the modules only they import", async () => {
    const { code } = await bundle('import { Hello } from "./Hello.polyph"; console.log(Hello);');

    expect(code).toContain("Hello ");
    expect(code).not.toContain("greets");
    expect(code).not.toContain("samples loaded");
  });

  it("keeps examples for the dev server and polyph test", async () => {
    const server = await createServer({
      ...settings(),
      server: { middlewareMode: true },
      optimizeDeps: { noDiscovery: true },
    });

    const transformed = await server.transformRequest("/Hello.polyph.tsx", { ssr: true });
    await server.close();

    expect(transformed?.code).toContain("greets");
  });

  it("leaves out the query cache when the app has no endpoints", async () => {
    const { modules } = await bundle(`import { mount } from "polyph";
      import { Hello } from "./Hello.polyph";
      mount(() => Hello({ name: "Jo" }));`);

    expect(modules.filter((id) => id.includes("query-core"))).toEqual([]);
  });

  it("includes the query cache when the app declares an endpoint", async () => {
    const { modules } = await bundle(`import { query, t } from "polyph";
      console.log(query.read({ returns: t.string(), run: () => "Jo" }));`);

    expect(modules.some((id) => id.includes("query-core"))).toBe(true);
  });

  async function bundle(
    entryCode: string,
  ): Promise<{ readonly code: string; readonly modules: ReadonlyArray<string> }> {
    vi.stubEnv("NODE_ENV", "production");
    await write("main.ts", entryCode);
    const result = await build({
      ...settings(),
      mode: "production",
      build: {
        write: false,
        minify: false,
        rollupOptions: { input: path.join(root, "main.ts") },
      },
    });
    const { output } = result as Rollup.RollupOutput;
    const chunks = output.filter((file) => file.type === "chunk");
    return {
      code: chunks.map((chunk) => chunk.code).join("\n"),
      modules: chunks.flatMap((chunk) => chunk.moduleIds),
    };
  }

  function settings(): InlineConfig {
    return {
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [polyph()],
      resolve: {
        alias: {
          "polyph/dom": path.join(CORE_DIST, "dom.mjs"),
          polyph: path.join(CORE_DIST, "index.mjs"),
        },
      },
    };
  }

  async function write(name: string, content: string): Promise<void> {
    await fs.writeFile(path.join(root, name), content, "utf8");
  }
});
