import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type * as CoreModule from "polyph";
import { createServer, type ViteDevServer } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { polyph } from "../vite";

const BASE64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const VALID_COUNTER_SOURCE = [
  'import { component, t } from "polyph";',
  "",
  'export const Counter = component("Counter", {',
  "  props: {",
  "    initialCount: t.default(t.int(), 0),",
  "  },",
  '  initial: "ready",',
  "  ctx: (props) => ({ count: props.initialCount }),",
  "  states: {",
  "    ready: {",
  "      on: {",
  "        inc: { assign: (ctx) => ({ count: ctx.count + 1 }) },",
  "      },",
  "    },",
  "  },",
  "  view: ({ ctx, on }) => (",
  "    <div>",
  '      <span data-testid="count">{ctx.count}</span>',
  '      <button data-testid="inc" onClick={on("inc")}>Add</button>',
  "    </div>",
  "  ),",
  "});",
  "",
].join("\n");

describe("Vite plugin for *.polyph.tsx", () => {
  const tempDirs: string[] = [];
  const servers: ViteDevServer[] = [];

  afterEach(async () => {
    document.body.innerHTML = "";
    while (servers.length > 0) {
      await servers.pop()!.close();
    }
    while (tempDirs.length > 0) {
      await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it("compiles *.polyph.tsx to DOM code with accurate v3 source maps", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-vite-");
    await fs.writeFile(
      path.join(tmpDir, "Counter.polyph.tsx"),
      VALID_COUNTER_SOURCE,
      "utf8",
    );
    const server = await createViteTestServer(tmpDir, servers);

    const transformed = await server.transformRequest("/Counter.polyph.tsx");

    expect(transformed?.code).toContain("_$template(");
    expect(transformed?.code).toContain("dom.mjs");
    const rawMap = transformed!.map as {
      version: number;
      sourcesContent?: string[];
      mappings: string;
    };
    expect(rawMap.version).toBe(3);
    expect(rawMap.sourcesContent?.[0]).toBe(VALID_COUNTER_SOURCE);
    const counterGenLine =
      transformed!.code
        .split("\n")
        .findIndex((line) => line.includes('component("Counter"')) + 1;
    expect(findMappedOriginalLine(rawMap.mappings, counterGenLine)).toBe(3);
  });

  it("executes compiled *.polyph.tsx and updates DOM state on user interaction", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-vite-dom-");
    await fs.writeFile(
      path.join(tmpDir, "Counter.polyph.tsx"),
      VALID_COUNTER_SOURCE,
      "utf8",
    );
    const server = await createViteTestServer(tmpDir, servers);
    const coreMod = (await server.ssrLoadModule("polyph")) as typeof CoreModule;
    const mod = (await server.ssrLoadModule("/Counter.polyph.tsx")) as {
      Counter: (props: { initialCount?: number }) => unknown;
    };

    const app = coreMod.mount(() => mod.Counter({ initialCount: 2 }) as never, {
      verify: true,
    });
    expect(
      app.container.querySelector('[data-testid="count"]')?.textContent,
    ).toBe("2");

    const btn = app.container.querySelector(
      '[data-testid="inc"]',
    ) as HTMLButtonElement;
    btn.click();
    await app.flush();

    expect(
      app.container.querySelector('[data-testid="count"]')?.textContent,
    ).toBe("3");
    app.unmount();
  });

  it("rejects invalid *.polyph.tsx in Vite dev server with POLYPH diagnostic", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-vite-err-");
    await fs.writeFile(
      path.join(tmpDir, "Broken.polyph.tsx"),
      `import { component } from "polyph";
export const Broken = component("Broken", {
  initial: "idle",
  states: { idle: { on: { go: {} } } },
  view: ({ send }) => <button onClick={send("go")}>Go</button>,
});
`,
      "utf8",
    );
    const server = await createViteTestServer(tmpDir, servers);

    await expect(
      server.transformRequest("/Broken.polyph.tsx"),
    ).rejects.toThrow(/POLYPH406/);
  });

  it("strips query strings from *.polyph.tsx module IDs before transforming", async () => {
    const plugin = polyph({ domModuleName: "custom/dom" });
    const transform = getTransformHook(plugin);

    const result = await transform.call(
      createPluginContext(),
      `import { component } from "polyph";
export const Ok = component("Ok", { view: () => <div>ok</div> });`,
      "/virtual/Ok.polyph.tsx?import&v=123",
    );

    expect(result).not.toBeNull();
    expect(result!.code).toContain("custom/dom");
  });

  it.each([
    ["non-polyph file", "/virtual/App.tsx"],
    ["node_modules polyph file", "/project/node_modules/pkg/Btn.polyph.tsx"],
  ])("skips %s and returns null", async (_label, moduleId) => {
    const plugin = polyph();
    const transform = getTransformHook(plugin);

    const result = await transform.call(
      createPluginContext(),
      "export const x = 1;",
      moduleId,
    );

    expect(result).toBeNull();
  });

  async function createTempDir(
    registry: string[],
    prefix: string,
  ): Promise<string> {
    const dir = await fs.realpath(
      await fs.mkdtemp(path.join(os.tmpdir(), prefix)),
    );
    registry.push(dir);
    return dir;
  }

  async function createViteTestServer(
    root: string,
    registry: ViteDevServer[],
  ): Promise<ViteDevServer> {
    const corePkgDir = path.resolve(__dirname, "../../../core");
    const server = await createServer({
      root,
      plugins: [polyph()],
      resolve: {
        conditions: ["browser", "development"],
        alias: {
          "polyph/dom": path.join(corePkgDir, "dist/dom.mjs"),
          polyph: path.join(corePkgDir, "dist/index.mjs"),
        },
      },
      ssr: {
        noExternal: ["solid-js", "polyph"],
        resolve: {
          conditions: ["browser", "development"],
          externalConditions: ["browser", "development"],
        },
      },
      server: { middlewareMode: true },
      appType: "custom",
      optimizeDeps: { noDiscovery: true },
      logLevel: "silent",
    });
    registry.push(server);
    return server;
  }

  function getTransformHook(plugin: ReturnType<typeof polyph>) {
    return plugin.transform as (
      this: { warn(msg: string): void; error(msg: string): never },
      code: string,
      id: string,
    ) => Promise<{ code: string; map?: unknown } | null>;
  }

  function createPluginContext() {
    return {
      warn() {},
      error(msg: string): never {
        throw new Error(msg);
      },
    };
  }
});

function decodeVlqSegment(
  segment: string,
  state: { genCol: number; srcIdx: number; srcLine: number; srcCol: number },
): { genCol: number; srcIdx: number; srcLine: number; srcCol: number } | null {
  if (!segment) return null;
  let i = 0;
  const decodeNext = (): number => {
    let result = 0;
    let shift = 0;
    let continuation = true;
    while (continuation && i < segment.length) {
      const char = segment[i++]!;
      const digit = BASE64_CHARS.indexOf(char);
      continuation = (digit & 32) !== 0;
      result += (digit & 31) << shift;
      shift += 5;
    }
    const negate = (result & 1) === 1;
    const value = result >> 1;
    return negate ? -value : value;
  };

  state.genCol += decodeNext();
  if (i >= segment.length) return null;
  state.srcIdx += decodeNext();
  state.srcLine += decodeNext();
  state.srcCol += decodeNext();
  return { ...state };
}

function findMappedOriginalLine(
  mappings: string,
  targetGeneratedLine1Based: number,
): number | null {
  const lines = mappings.split(";");
  const state = { genCol: 0, srcIdx: 0, srcLine: 0, srcCol: 0 };

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    state.genCol = 0;
    const segments = lines[lineIdx]!.split(",").filter(Boolean);
    for (const seg of segments) {
      const decoded = decodeVlqSegment(seg, state);
      if (decoded && lineIdx + 1 === targetGeneratedLine1Based) {
        return decoded.srcLine + 1;
      }
    }
  }
  return null;
}
