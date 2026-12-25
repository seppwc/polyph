import * as fs from "node:fs/promises";
import * as http from "node:http";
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
  "  events: { inc: null },",
  '  initial: "ready",',
  "  ctx: (props) => ({ count: props.initialCount }),",
  "  states: {",
  "    ready: {",
  "      on: {",
  "        inc: { assign: (ctx) => ({ count: ctx.count + 1 }) },",
  "      },",
  "    },",
  "  },",
  "  view: ({ ctx, send }) => (",
  "    <div>",
  '      <span data-testid="count">{ctx.count}</span>',
  '      <button data-testid="inc" onClick={() => send("inc")}>Add</button>',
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
  events: { go: null },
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

  it("serves static routes, query schemas, components, and stores at GET /__polyph before client connects", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-vite-introspect-static-");
    await fs.writeFile(
      path.join(tmpDir, "App.polyph.tsx"),
      `import { component, query, route, routes, store, t } from "polyph";

export const SessionStore = store("Session", {
  initial: "guest",
  ctx: {},
  states: { guest: {}, authed: {} },
});

export const fetchTodos = query.read({
  args: t.object({ limit: t.int() }),
  returns: t.array(t.string()),
  run: async () => ["a"],
});

export const Home = component("Home", {
  stores: { session: SessionStore },
  initial: "idle",
  ctx: { count: 0 },
  states: { idle: {} },
  view: () => <div>Home</div>,
});

export const NotFound = component("NotFound", {
  view: () => <div>404</div>,
});

export const appRoutes = routes({
  home: route("/", { component: Home }),
  detail: route("/items/:id", {
    params: t.object({ id: t.string() }),
    guard: () => true,
    component: Home,
  }),
  notFound: route("*", { component: NotFound }),
});
`,
      "utf8",
    );

    const server = await createViteHttpServer(tmpDir, servers);
    const res = await httpRequest(server, "GET", "/__polyph");

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("application/json");
    const json = JSON.parse(res.body);

    expect(json.connected).toBe(false);
    expect(json.app).toBeNull();
    expect(json.routes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "home", pattern: "/", hasGuard: false }),
        expect.objectContaining({
          name: "detail",
          pattern: "/items/:id",
          hasGuard: true,
        }),
        expect.objectContaining({ name: "notFound", pattern: "*", hasGuard: false }),
      ]),
    );
    expect(json.api).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "fetchTodos", kind: "read" }),
      ]),
    );
    expect(json.static.components).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Home",
          initial: "idle",
          states: ["idle"],
          stores: ["session"],
        }),
      ]),
    );
    expect(json.static.stores).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Session",
          initial: "guest",
          states: ["guest", "authed"],
        }),
      ]),
    );
  });

  it("serves live app state, component tree, bindings, stores, routes, and api schemas at /__polyph", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-vite-introspect-live-");
    await fs.writeFile(
      path.join(tmpDir, "Counter.polyph.tsx"),
      VALID_COUNTER_SOURCE,
      "utf8",
    );

    const server = await createViteHttpServer(tmpDir, servers);
    const coreMod = (await server.ssrLoadModule("polyph")) as typeof CoreModule;
    const mod = (await server.ssrLoadModule("/Counter.polyph.tsx")) as {
      Counter: (props: { initialCount?: number }) => unknown;
    };

    const app = coreMod.mount(() => mod.Counter({ initialCount: 5 }) as never);
    await app.flush();

    // Post initial introspection snapshot (as browser __POLYPH_DEV_HOOK__ does)
    const post1 = await httpRequest(
      server,
      "POST",
      "/__polyph",
      JSON.stringify(app.introspect()),
    );
    expect(post1.statusCode).toBe(200);

    const get1 = await httpRequest(server, "GET", "/__polyph");
    expect(get1.statusCode).toBe(200);
    const body1 = JSON.parse(get1.body);
    expect(body1.connected).toBe(true);
    expect(body1.app.component).toBe("Counter");
    expect(body1.app.state).toBe("ready");
    expect(body1.app.ctx).toEqual({ count: 5 });
    expect(body1.componentTree).toHaveLength(1);
    expect(body1.componentTree[0].component).toBe("Counter");
    expect(body1.bindings.components).toHaveLength(1);

    // Mutate state via UI click and re-report
    const btn = app.container.querySelector(
      '[data-testid="inc"]',
    ) as HTMLButtonElement;
    btn.click();
    await app.flush();

    await httpRequest(
      server,
      "POST",
      "/__polyph",
      JSON.stringify(app.introspect()),
    );

    const get2 = await httpRequest(server, "GET", "/__polyph");
    const body2 = JSON.parse(get2.body);
    expect(body2.app.ctx).toEqual({ count: 6 });

    // Disconnect on unmount
    app.unmount();
    await httpRequest(
      server,
      "POST",
      "/__polyph",
      JSON.stringify({ disconnected: true }),
    );
    const get3 = await httpRequest(server, "GET", "/__polyph");
    expect(JSON.parse(get3.body).connected).toBe(false);
  });

  it("injects __POLYPH_DEV_HOOK__ into HTML only during Vite dev serve mode", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-vite-html-");
    const server = await createViteTestServer(tmpDir, servers);

    const devHtml = await server.transformIndexHtml(
      "/index.html",
      "<html><head></head><body></body></html>",
    );
    expect(devHtml).toContain("__POLYPH_DEV_HOOK__");
    expect(devHtml).toContain("/__polyph");

    const plugin = polyph();
    const hook = plugin.transformIndexHtml as (
      html: string,
      ctx: { server?: ViteDevServer },
    ) => unknown;
    expect(hook("<html></html>", {})).toBeUndefined();
  });

  it("injects HMR registration and import.meta.hot.accept() in Vite dev mode", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-vite-hmr-");
    await fs.writeFile(
      path.join(tmpDir, "Counter.polyph.tsx"),
      VALID_COUNTER_SOURCE,
      "utf8",
    );
    const server = await createViteTestServer(tmpDir, servers);

    const transformed = await server.transformRequest("/Counter.polyph.tsx");

    expect(transformed?.code).toContain("virtual:polyph-hmr");
    expect(transformed?.code).toContain("import.meta.hot.accept()");
    expect(transformed?.code).toContain("__polyph_hmr_reg");
  });

  it("declares a component before the module code that uses it", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-vite-hmr-order-");
    await fs.writeFile(
      path.join(tmpDir, "Counter.polyph.tsx"),
      `${VALID_COUNTER_SOURCE}\nexport const counterName = Counter.displayName;\n`,
      "utf8",
    );
    const server = await createViteTestServer(tmpDir, servers);

    const transformed = await server.transformRequest("/Counter.polyph.tsx");
    const code = transformed!.code;

    expect(code.indexOf("export const Counter =")).toBeLessThan(
      code.indexOf("export const counterName ="),
    );
  });

  it("hot-swaps mounted Polyph components in place via virtual:polyph-hmr", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-vite-hmr-swap-");
    const server = await createViteTestServer(tmpDir, servers);
    const coreMod = (await server.ssrLoadModule("polyph")) as typeof CoreModule;
    const hmrMod = (await server.ssrLoadModule("virtual:polyph-hmr")) as {
      registerComponent: (
        moduleId: string,
        exportName: string,
        impl: ReturnType<typeof coreMod.component>,
      ) => ReturnType<typeof coreMod.component>;
    };

    const V1 = coreMod.component("Greeting", {
      view: () => {
        const el = document.createElement("span");
        el.textContent = "Hello v1";
        return el as unknown as never;
      },
    });
    const V2 = coreMod.component("Greeting", {
      view: () => {
        const el = document.createElement("span");
        el.textContent = "Hello v2";
        return el as unknown as never;
      },
    });

    const Greeting = hmrMod.registerComponent("/Greeting.polyph.tsx", "Greeting", V1);
    const app = coreMod.mount(() => Greeting({}) as never, { verify: true });
    expect(app.container.textContent).toBe("Hello v1");

    const GreetingReloaded = hmrMod.registerComponent(
      "/Greeting.polyph.tsx",
      "Greeting",
      V2,
    );
    await app.flush();

    expect(GreetingReloaded).toBe(Greeting);
    expect(app.container.textContent).toBe("Hello v2");
    app.unmount();
  });

  it("does not re-run HMR wrapper memo when component props update", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-vite-hmr-props-");
    const server = await createViteTestServer(tmpDir, servers);
    const coreMod = (await server.ssrLoadModule("polyph")) as typeof CoreModule;
    const hmrMod = (await server.ssrLoadModule("virtual:polyph-hmr")) as {
      registerComponent: (
        moduleId: string,
        exportName: string,
        impl: ReturnType<typeof coreMod.component>,
      ) => ReturnType<typeof coreMod.component>;
    };

    const LabelStore = coreMod.store("LabelStore", {
      initial: "ready",
      ctx: { label: "first" },
      events: { set: coreMod.t.string() },
      states: {
        ready: {
          on: {
            set: {
              assign: (_, env) => ({ label: String(env.event ?? "") }),
            },
          },
        },
      },
    });

    let viewRuns = 0;
    const Item = coreMod.component("Item", {
      props: { label: coreMod.t.string() },
      view: () => {
        viewRuns += 1;
        const el = document.createElement("span");
        el.textContent = "item";
        return el as unknown as never;
      },
    });

    const HmrItem = hmrMod.registerComponent("/Item.polyph.tsx", "Item", Item as never);
    const Parent = coreMod.component("Parent", {
      stores: { labels: LabelStore },
      view: ({ stores }) =>
        HmrItem({
          get label() {
            return stores.labels.ctx.label;
          },
        }) as never,
    });

    const app = coreMod.mount(() => Parent({}) as never, {
      stores: [LabelStore],
      verify: true,
    });

    expect(viewRuns).toBe(1);

    LabelStore.send("set", "second");
    await app.flush();

    expect(viewRuns).toBe(1);
    app.unmount();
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

  async function createViteHttpServer(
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
      server: { port: 0, host: "127.0.0.1" },
      appType: "custom",
      optimizeDeps: { noDiscovery: true },
      logLevel: "silent",
    });
    await server.listen();
    registry.push(server);
    return server;
  }

  function httpRequest(
    server: ViteDevServer,
    method: "GET" | "POST",
    urlPath: string,
    body?: string,
  ): Promise<{
    statusCode: number;
    headers: http.IncomingHttpHeaders;
    body: string;
  }> {
    const addr = server.httpServer!.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Expected TCP address");
    }
    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port: addr.port,
          path: urlPath,
          method,
          headers: body
            ? {
                "content-type": "application/json",
                "content-length": Buffer.byteLength(body),
              }
            : undefined,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => {
            resolve({
              statusCode: res.statusCode ?? 0,
              headers: res.headers,
              body: Buffer.concat(chunks).toString("utf8"),
            });
          });
        },
      );
      req.on("error", reject);
      if (body) req.write(body);
      req.end();
    });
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
