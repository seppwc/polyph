import * as fs from "node:fs";
import type { IncomingMessage } from "node:http";
import * as path from "node:path";
import type { HtmlTagDescriptor, Plugin } from "vite";
import {
  extractStaticMetadata,
  type StaticApiMetadata,
  type StaticComponentMetadata,
  type StaticFileMetadata,
  type StaticRouteMetadata,
  type StaticStoreMetadata,
} from "./analysis/introspect-ast";
import { createAnalyzer, type PolyphAnalyzer } from "./analysis/program";
import { VIRTUAL_HMR_ID, wrapComponentsForHmr } from "./codegen/hmr";
import { compileCode } from "./core/compile";
import { formatDiagnostic } from "./core/format";
import { isPolyphFile, PolyphCompileError } from "./core/types";
import { findSolidLibraries, isInstalled } from "./solid-libraries";

export interface PolyphViteOptions {
  readonly include?: RegExp | ((id: string) => boolean);
  readonly exclude?: RegExp | ((id: string) => boolean);
  readonly domModuleName?: string;
  readonly strict?: boolean;
  readonly failOnError?: boolean;
  readonly tsConfigPath?: string;
  /** Reuses an existing analyzer, and the files it has already parsed. */
  readonly analyzer?: PolyphAnalyzer;
}

interface LiveIntrospectionPayload {
  readonly component?: string | null;
  readonly state?: string | null;
  readonly ctx?: Record<string, unknown>;
  readonly a11y?: ReadonlyArray<unknown>;
  readonly query?: Record<string, unknown>;
  readonly componentTree?: ReadonlyArray<unknown>;
  readonly bindings?: {
    readonly components?: ReadonlyArray<unknown>;
    readonly queries?: ReadonlyArray<unknown>;
  };
  readonly stores?: Record<string, unknown>;
  readonly route?: unknown;
  readonly routes?: ReadonlyArray<unknown>;
  readonly api?: ReadonlyArray<unknown>;
  readonly disconnected?: boolean;
}

const DEV_HOOK_SCRIPT = `(() => {
  let pending = false;
  let latestIntrospect = null;
  function send(payload) {
    try {
      fetch("/__polyph", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {});
    } catch {}
  }
  globalThis.__POLYPH_DEV_HOOK__ = (event) => {
    if (!event) return;
    if (event.type === "unmount") {
      latestIntrospect = null;
      send({ disconnected: true });
      return;
    }
    if (typeof event.introspect === "function") {
      latestIntrospect = event.introspect;
      if (!pending) {
        pending = true;
        queueMicrotask(() => {
          pending = false;
          if (latestIntrospect) {
            send(latestIntrospect());
          }
        });
      }
    }
  };
})();`;

function matchesFilter(
  filter: RegExp | ((id: string) => boolean) | undefined,
  id: string,
): boolean {
  if (!filter) return false;
  if (typeof filter === "function") return filter(id);
  return filter.test(id);
}

function scanProjectSourceFiles(
  rootDir: string,
  staticByFile: Map<string, StaticFileMetadata>,
): void {
  const skipDirs = new Set(["node_modules", "dist", ".git", ".turbo"]);

  const walk = (dir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name)) {
          walk(path.join(dir, entry.name));
        }
        continue;
      }
      if (!entry.isFile()) continue;
      if (
        (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
        !entry.name.endsWith(".d.ts")
      ) {
        const fullPath = path.join(dir, entry.name);
        try {
          const code = fs.readFileSync(fullPath, "utf8");
          if (
            code.includes("routes(") ||
            code.includes("query.") ||
            code.includes("component(") ||
            code.includes("store(")
          ) {
            staticByFile.set(fullPath, extractStaticMetadata(code, fullPath));
          }
        } catch {
          // Ignore unreadable files
        }
      }
    }
  };

  walk(rootDir);
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

/** What Polyph and Solid libraries must share one copy of during development. */
const SHARED_WITH_SOLID_LIBRARIES = [
  "polyph",
  "polyph/dom",
  "solid-js",
  "solid-js/web",
  "solid-js/store",
];

const RESOLVED_VIRTUAL_HMR_ID = "\0virtual:polyph-hmr";

const HMR_RUNTIME_CODE = `import { createMemo, createSignal, untrack } from "solid-js";

const registry = new Map();

export function registerComponent(moduleId, exportName, impl) {
  const key = moduleId + "::" + exportName;
  let entry = registry.get(key);
  if (!entry) {
    const [getImpl, setImpl] = createSignal(impl);
    const wrapper = (props) =>
      createMemo(() => {
        const implFn = getImpl();
        return untrack(() => implFn(props));
      });
    Object.defineProperty(wrapper, "displayName", {
      value: impl.displayName || exportName,
      configurable: true,
    });
    if ("examples" in impl) {
      wrapper.examples = impl.examples;
    }
    entry = { wrapper, setImpl };
    registry.set(key, entry);
  } else {
    if ("examples" in impl) {
      entry.wrapper.examples = impl.examples;
    }
    entry.setImpl(() => impl);
  }
  return entry.wrapper;
}
`;

export function polyph(options: PolyphViteOptions = {}): Plugin {
  const include = options.include ?? isPolyphFile;
  const exclude = options.exclude ?? /\/node_modules\//;
  const analyzer = options.analyzer ?? createAnalyzer();
  const staticByFile = new Map<string, StaticFileMetadata>();
  let isDevServer = false;
  let isProductionBuild = false;
  let rootDir = process.cwd();
  let liveState: LiveIntrospectionPayload | null = null;
  let lastReportTimestamp: number | null = null;

  const aggregateStatic = () => {
    const routes: StaticRouteMetadata[] = [];
    const api: StaticApiMetadata[] = [];
    const components: StaticComponentMetadata[] = [];
    const stores: StaticStoreMetadata[] = [];

    for (const meta of staticByFile.values()) {
      routes.push(...meta.routes);
      api.push(...meta.api);
      components.push(...meta.components);
      stores.push(...meta.stores);
    }

    return { routes, api, components, stores };
  };

  return {
    name: "polyph",
    enforce: "pre",
    config(userConfig) {
      const root = userConfig.root ?? process.cwd();
      const libraries = findSolidLibraries(root);
      if (libraries.length === 0) return;

      const canPrebundle =
        !userConfig.optimizeDeps?.noDiscovery && isInstalled(root, "solid-js");
      return {
        // `polyph test` would otherwise get their server builds, which render nothing.
        ssr: { noExternal: libraries },
        ...(canPrebundle && {
          optimizeDeps: { include: SHARED_WITH_SOLID_LIBRARIES },
        }),
      };
    },
    configResolved(config) {
      isDevServer = config.command === "serve";
      isProductionBuild = config.command === "build" && config.isProduction;
      rootDir = config.root;
    },
    async resolveId(id, importer) {
      if (id === VIRTUAL_HMR_ID) {
        return RESOLVED_VIRTUAL_HMR_ID;
      }
      if (importer === RESOLVED_VIRTUAL_HMR_ID && id === "solid-js") {
        const polyphEntry = await this.resolve(
          "polyph",
          path.join(rootDir, "index.html"),
          { skipSelf: true },
        );
        if (polyphEntry) {
          return this.resolve("solid-js", polyphEntry.id, { skipSelf: true });
        }
      }
      return null;
    },
    load(id) {
      if (id === RESOLVED_VIRTUAL_HMR_ID) {
        return HMR_RUNTIME_CODE;
      }
      return null;
    },
    configureServer(server) {
      scanProjectSourceFiles(server.config.root, staticByFile);

      server.middlewares.use((req, res, next) => {
        const urlPath = req.url?.split("?")[0];
        if (urlPath !== "/__polyph" && urlPath !== "/__polyph/") {
          next();
          return;
        }

        if (req.method === "POST") {
          readJsonBody(req)
            .then((body) => {
              const payload = body as LiveIntrospectionPayload;
              if (payload && payload.disconnected) {
                liveState = null;
                lastReportTimestamp = null;
              } else {
                liveState = payload;
                lastReportTimestamp = Date.now();
              }
              res.statusCode = 200;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ ok: true }));
            })
            .catch(() => {
              res.statusCode = 400;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ ok: false, error: "Invalid JSON" }));
            });
          return;
        }

        if (req.method === "GET") {
          const staticMeta = aggregateStatic();
          const connected = liveState !== null;
          const liveRoutes = liveState?.routes ?? [];
          const liveApi = liveState?.api ?? [];

          const payload = {
            connected,
            timestamp: lastReportTimestamp,
            app: connected
              ? {
                  component: liveState?.component ?? null,
                  state: liveState?.state ?? null,
                  ctx: liveState?.ctx ?? {},
                  a11y: liveState?.a11y ?? [],
                  query: liveState?.query ?? {},
                  route: liveState?.route ?? null,
                }
              : null,
            componentTree: connected ? (liveState?.componentTree ?? []) : [],
            bindings: connected
              ? {
                  components: liveState?.bindings?.components ?? [],
                  queries: liveState?.bindings?.queries ?? [],
                }
              : { components: [], queries: [] },
            stores: connected ? (liveState?.stores ?? {}) : {},
            routes: liveRoutes.length > 0 ? liveRoutes : staticMeta.routes,
            api: liveApi.length > 0 ? liveApi : staticMeta.api,
            static: staticMeta,
          };

          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(payload, null, 2));
          return;
        }

        next();
      });
    },
    transformIndexHtml(_html, ctx) {
      if (!ctx.server) return;
      const tags: HtmlTagDescriptor[] = [
        {
          tag: "script",
          attrs: { type: "module" },
          children: DEV_HOOK_SCRIPT,
          injectTo: "head-prepend",
        },
      ];
      return tags;
    },
    async transform(code, id, transformOptions) {
      const [filePath] = id.split("?");
      if (!filePath) return null;
      if (matchesFilter(exclude, filePath)) return null;

      if (
        (filePath.endsWith(".ts") || filePath.endsWith(".tsx")) &&
        !filePath.endsWith(".d.ts")
      ) {
        staticByFile.set(filePath, extractStaticMetadata(code, filePath));
      }

      if (!matchesFilter(include, filePath)) return null;

      try {
        const result = await compileCode(code, filePath, {
          analyzer,
          domModuleName: options.domModuleName,
          strict: options.strict,
          failOnError: options.failOnError,
          tsConfigPath: options.tsConfigPath,
          sourceMap: true,
          removeExamples: isProductionBuild,
        });

        for (const diagnostic of result.diagnostics) {
          if (diagnostic.severity === "warning") {
            this.warn(formatDiagnostic(diagnostic));
          }
        }

        const outputCode =
          isDevServer && !transformOptions?.ssr
            ? wrapComponentsForHmr(result.code, filePath)
            : result.code;

        return {
          code: outputCode,
          map: result.map ?? undefined,
        };
      } catch (err) {
        if (err instanceof PolyphCompileError) {
          const first = err.diagnostics[0];
          if (first) {
            this.error(err.message, {
              line: first.span.line,
              column: first.span.column - 1,
            });
          } else {
            this.error(err.message);
          }
        }
        throw err;
      }
    },
  };
}

export const polyphPlugin = polyph;
export default polyph;
