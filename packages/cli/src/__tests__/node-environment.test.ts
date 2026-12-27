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

  it("runs Solid libraries that use the page, without Vite settings", async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "polyph-library-"));
    const library = path.join(dir, "node_modules/fading-panel");
    await fs.mkdir(library, { recursive: true });
    await fs.symlink(
      path.resolve(import.meta.dirname, "../../../core/node_modules/solid-js"),
      path.join(dir, "node_modules/solid-js"),
    );
    const files = {
      "package.json": '{ "dependencies": { "fading-panel": "1" } }',
      "node_modules/fading-panel/package.json": JSON.stringify({
        name: "fading-panel",
        type: "module",
        exports: { solid: "./missing.jsx", browser: "./browser.js", node: "./server.js" },
        peerDependencies: { "solid-js": "1" },
      }),
      "node_modules/fading-panel/server.js": "throw new Error('server build');",
      "node_modules/fading-panel/browser.js": `
import { onCleanup, onMount } from "solid-js";

export function FadingPanel() {
  const panel = document.createElement("h1");
  onMount(() => {
    document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    panel.textContent = getComputedStyle(panel).animationName === "fade" ? "Fading" : "Still";
  });
  onCleanup(() => setTimeout(() => panel.dispatchEvent(new CustomEvent("closed"))));
  return panel;
}
`,
      "Page.polyph.tsx": `
import { FadingPanel } from "fading-panel";
import { component } from "polyph";

export const Page = component("Page", {
  view: () => <main><FadingPanel /></main>,
  examples: [
    { name: "mounts", expect: { a11y: [{ role: "heading", name: "Still" }] } },
  ],
});
`,
    };
    for (const [name, content] of Object.entries(files)) {
      await fs.writeFile(path.join(dir, name), content);
    }
    const stdout: string[] = [];
    const runtime = {
      cwd: () => dir!,
      stdout: (message: string) => stdout.push(message),
      stderr: () => {},
    };

    await runCli(["test", dir], runtime);

    expect(stdout.join("\n")).toContain("1/1 passed");
  });
});
