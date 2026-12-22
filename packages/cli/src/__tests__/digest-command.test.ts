import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CHARS_PER_TOKEN_ESTIMATE,
  runCli,
  type CliRuntime,
  type PolyphDigest,
} from "../index";

describe("@polyph/cli polyph digest", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it("returns 1 and prints error on unknown option", async () => {
    const { runtime, stderr } = createCliRuntime(process.cwd());

    const exitCode = await runCli(["digest", "--bogus"], runtime);

    expect(exitCode).toBe(1);
    expect(stderr[0]).toContain("Unknown option: --bogus");
  });

  it("emits markdown digest with installed package versions, UI primitives, defineApi endpoints, and routes", async () => {
    const tmpDir = await createTempApp({
      "package.json": JSON.stringify({
        name: "sample-app",
        dependencies: { polyph: "0.1.0" },
      }),
      "node_modules/polyph/package.json": JSON.stringify({
        name: "polyph",
        version: "0.1.0",
        types: "./dist/index.d.ts",
      }),
      "node_modules/polyph/dist/index.d.ts": [
        "export declare function component(name: string, def: unknown): unknown;",
        "export declare function defineApi(): unknown;",
        "export declare function routes(table: unknown): unknown;",
      ].join("\n"),
      "src/api.ts": `
import { defineApi, t } from "polyph";
export const listTodos = defineApi.read({
  args: t.object({ filter: t.optional(t.string()) }),
  returns: t.array(t.object({ id: t.string(), title: t.string() })),
  run: async () => [],
});
export const addTodo = defineApi.write({
  args: t.object({ title: t.string() }),
  returns: t.object({ id: t.string() }),
  optimistic: { target: listTodos, update: () => [] },
  run: async () => ({ id: "1" }),
});
`,
      "src/routes.ts": `
import { route, routes, t } from "polyph";
export const appRoutes = routes({
  home: route("/", { component: () => null }),
  todoDetail: route("/todos/:id", {
    params: t.object({ id: t.string() }),
    guard: () => true,
    component: () => null,
  }),
});
`,
    });
    const { runtime, stdout } = createCliRuntime(tmpDir);

    const exitCode = await runCli(["digest"], runtime);

    expect(exitCode).toBe(0);
    const md = stdout[0]!;
    expect(md).toContain("`polyph@0.1.0`");
    expect(md).toContain("component, defineApi, routes");
    expect(md).toContain("<Each items={T[]}");
    expect(md).toContain("<Boundary fallback=");
    expect(md).toContain("<Link to={RouteRef}");
    expect(md).toContain("`listTodos` (read)");
    expect(md).toContain("`addTodo` (write)");
    expect(md).toContain("[optimistic]");
    expect(md).toContain("`home` `/`");
    expect(md).toContain("`todoDetail` `/todos/:id`");
    expect(md).toContain("guard");
  });

  it("emits machine-readable JSON digest with --json", async () => {
    const tmpDir = await createTempApp({
      "src/api.ts": `
import { defineApi, t } from "polyph";
export const getUser = defineApi.read({
  args: t.object({ id: t.string() }),
  returns: t.object({ name: t.string() }),
  run: async () => ({ name: "Ada" }),
});
`,
      "src/routes.ts": `
import { route, routes } from "polyph";
export const appRoutes = routes({
  dashboard: route("/dashboard", { component: () => null }),
});
`,
    });
    const { runtime, stdout } = createCliRuntime(tmpDir);

    const exitCode = await runCli(["digest", "--json"], runtime);

    expect(exitCode).toBe(0);
    const parsed = JSON.parse(stdout[0]!) as PolyphDigest;
    expect(parsed.packages.length).toBeGreaterThan(0);
    expect(parsed.primitives.map((p) => p.name)).toContain("Each");
    expect(parsed.app.api[0]?.name).toBe("getUser");
    expect(parsed.app.routes[0]?.name).toBe("dashboard");
  });

  it("fits comfortably under 4k tokens for a typical app", async () => {
    const endpoints = Array.from({ length: 8 }, (_, idx) => {
      return `export const endpoint${idx} = defineApi.read({
  args: t.object({ id: t.string(), page: t.optional(t.int()) }),
  returns: t.array(t.object({ id: t.string(), title: t.string() })),
  run: async () => [],
});`;
    }).join("\n");
    const routeEntries = Array.from({ length: 8 }, (_, idx) => {
      return `  page${idx}: route("/page-${idx}/:id", { params: t.object({ id: t.string() }), component: () => null }),`;
    }).join("\n");
    const tmpDir = await createTempApp({
      "src/api.ts": `import { defineApi, t } from "polyph";\n${endpoints}`,
      "src/routes.ts": `import { route, routes, t } from "polyph";\nexport const appRoutes = routes({\n${routeEntries}\n});`,
      "src/TodoPanel.polyph.tsx": `import { component, t } from "polyph";
export const TodoPanel = component("TodoPanel", {
  props: { title: t.string() },
  initial: "idle",
  ctx: { count: 0 },
  states: { idle: {}, active: {} },
  view: ({ props }) => <p>{props.title}</p>,
});`,
    });
    const { runtime, stdout } = createCliRuntime(tmpDir);

    const exitCode = await runCli(["digest"], runtime);

    expect(exitCode).toBe(0);
    const estimatedTokens = Math.ceil(
      stdout[0]!.length / CHARS_PER_TOKEN_ESTIMATE,
    );
    expect(estimatedTokens).toBeLessThan(4000);
  });

  async function createTempApp(
    files: Record<string, string>,
  ): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "polyph-digest-"));
    tempDirs.push(dir);
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      await fs.mkdir(path.dirname(full), { recursive: true });
      await fs.writeFile(full, content, "utf8");
    }
    return dir;
  }

  function createCliRuntime(cwdPath: string): {
    runtime: CliRuntime;
    stdout: string[];
    stderr: string[];
  } {
    const stdout: string[] = [];
    const stderr: string[] = [];
    return {
      stdout,
      stderr,
      runtime: {
        stdout: (msg) => stdout.push(msg),
        stderr: (msg) => stderr.push(msg),
        cwd: () => cwdPath,
      },
    };
  }
});
