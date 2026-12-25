// @vitest-environment node
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "../index";

describe("polyph test outside a browser environment", () => {
  let dir: string | undefined;

  afterEach(async () => {
    if (dir) await fs.rm(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("runs in a CommonJS project whose Vite config imports vite", async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "polyph-commonjs-"));
    const files = {
      "package.json": '{ "name": "commonjs-app" }',
      "vite.config.ts":
        'import { defineConfig } from "vite";\nexport default defineConfig({});\n',
      "Working.polyph.tsx": `
import { component } from "polyph";

export const Working = component("Working", {
  view: () => <h1>Hi</h1>,
  examples: [
    { name: "greets", expect: { a11y: [{ role: "heading", name: "Hi" }] } },
  ],
});
`,
    };
    for (const [name, content] of Object.entries(files)) {
      await fs.writeFile(path.join(dir, name), content);
    }
    await fs.symlink(
      path.resolve(import.meta.dirname, "../../node_modules"),
      path.join(dir, "node_modules"),
    );
    const stdout: string[] = [];
    const runtime = {
      cwd: () => dir!,
      stdout: (message: string) => stdout.push(message),
      stderr: () => {},
    };

    const exitCode = await runCli(["test", dir], runtime);

    expect(exitCode).toBe(0);
    expect(stdout.join("\n")).toContain("1/1 passed");
  });
});
