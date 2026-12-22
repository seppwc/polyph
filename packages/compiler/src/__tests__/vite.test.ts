import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import type * as CoreModule from "@polyph/core";
import { polyph } from "../vite";

const BASE64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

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

describe("Vite plugin for *.polyph.tsx", () => {
  let tmpDir: string;
  let server: ViteDevServer | undefined;

  afterEach(async () => {
    document.body.innerHTML = "";
    if (server) {
      await server.close();
      server = undefined;
    }
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("compiles *.polyph.tsx in Vite dev server with accurate source maps and working DOM output", async () => {
    tmpDir = await fs.realpath(
      await fs.mkdtemp(path.join(os.tmpdir(), "polyph-vite-")),
    );
    const componentPath = path.join(tmpDir, "Counter.polyph.tsx");
    const source = [
      'import { component, t } from "@polyph/core";',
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

    await fs.writeFile(componentPath, source, "utf8");

    const corePkgDir = path.resolve(__dirname, "../../../core");
    server = await createServer({
      root: tmpDir,
      plugins: [polyph()],
      resolve: {
        conditions: ["browser", "development"],
        alias: {
          "@polyph/core/dom": path.join(corePkgDir, "dist/dom.mjs"),
          "@polyph/core": path.join(corePkgDir, "dist/index.mjs"),
        },
      },
      ssr: {
        noExternal: ["solid-js", "@polyph/core"],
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

    const transformed = await server.transformRequest("/Counter.polyph.tsx");
    expect(transformed).not.toBeNull();
    expect(transformed!.code).toContain("_$template(");
    expect(transformed!.code).toContain("dom.mjs");
    expect(transformed!.map).not.toBeNull();

    const rawMap = transformed!.map as {
      version: number;
      sources: string[];
      sourcesContent?: string[];
      mappings: string;
    };
    expect(rawMap.version).toBe(3);
    expect(rawMap.sourcesContent?.[0]).toBe(source);

    // Verify source map accurately maps a generated line containing component("Counter" back to line 3
    const genLines = transformed!.code.split("\n");
    const counterGenLine =
      genLines.findIndex((line) => line.includes('component("Counter"')) + 1;
    expect(counterGenLine).toBeGreaterThan(0);
    const mappedSrcLine = findMappedOriginalLine(
      rawMap.mappings,
      counterGenLine,
    );
    expect(mappedSrcLine).toBe(3);

    // Verify the compiled module actually runs and updates DOM via Vite ssrLoadModule
    const coreMod = (await server.ssrLoadModule(
      "@polyph/core",
    )) as typeof CoreModule;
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
    tmpDir = await fs.realpath(
      await fs.mkdtemp(path.join(os.tmpdir(), "polyph-vite-err-")),
    );
    const badPath = path.join(tmpDir, "Broken.polyph.tsx");
    await fs.writeFile(
      badPath,
      `import { component } from "@polyph/core";
export const Broken = component("Broken", {
  initial: "idle",
  states: { idle: { on: { go: {} } } },
  view: ({ send }) => <button onClick={send("go")}>Go</button>,
});
`,
      "utf8",
    );

    server = await createServer({
      root: tmpDir,
      plugins: [polyph()],
      server: { middlewareMode: true },
      appType: "custom",
      optimizeDeps: { noDiscovery: true },
      logLevel: "silent",
    });

    await expect(
      server.transformRequest("/Broken.polyph.tsx"),
    ).rejects.toThrow(/POLYPH406/);
  });
});
