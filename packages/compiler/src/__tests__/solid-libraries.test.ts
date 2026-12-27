import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { resolveConfig } from "vite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { polyph } from "../vite";

describe("Vite settings for SolidJS libraries", () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "polyph-solid-"));
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("bundles installed Solid libraries, and the ones they use, for polyph test", async () => {
    await writePackage(".", { dependencies: { dialogs: "1", "date-math": "1" } });
    await writePackage("node_modules/dialogs", {
      dependencies: { "focus-trap": "1" },
      peerDependencies: { "solid-js": "1" },
    });
    await writePackage("node_modules/dialogs/node_modules/focus-trap", {
      peerDependencies: { "solid-js": "1" },
    });
    await writePackage("node_modules/date-math", {});

    const config = await resolveConfig({ root, plugins: [polyph()] }, "serve");

    expect(config.ssr.noExternal).toEqual(["dialogs", "focus-trap"]);
  });

  it("shares one copy of Solid with the libraries during development", async () => {
    await writePackage(".", { dependencies: { dialogs: "1", "solid-js": "1" } });
    await writePackage("node_modules/dialogs", { peerDependencies: { "solid-js": "1" } });
    await writePackage("node_modules/solid-js", {});

    const config = await resolveConfig({ root, plugins: [polyph()] }, "serve");

    expect(config.optimizeDeps.include).toEqual([
      "polyph",
      "polyph/dom",
      "solid-js",
      "solid-js/web",
      "solid-js/store",
    ]);
  });

  it("keeps the settings of the project", async () => {
    await writePackage(".", { devDependencies: { dialogs: "1" } });
    await writePackage("node_modules/dialogs", { dependencies: { "solid-js": "1" } });

    const config = await resolveConfig(
      { root, plugins: [polyph()], ssr: { noExternal: ["charts"] } },
      "serve",
    );

    expect(config.ssr.noExternal).toEqual(["charts", "dialogs"]);
  });

  it("changes nothing in a project without Solid libraries", async () => {
    await writePackage(".", { dependencies: { polyph: "1" } });
    await writePackage("node_modules/polyph", { dependencies: { "solid-js": "1" } });

    const config = await resolveConfig({ root, plugins: [polyph()] }, "serve");

    expect(config.ssr.noExternal).toBeUndefined();
    expect(config.optimizeDeps.include).toBeUndefined();
  });

  async function writePackage(dir: string, manifest: object): Promise<void> {
    await fs.mkdir(path.join(root, dir), { recursive: true });
    await fs.writeFile(
      path.join(root, dir, "package.json"),
      JSON.stringify(manifest),
    );
  }
});
