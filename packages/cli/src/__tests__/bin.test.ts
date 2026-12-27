// @vitest-environment node
import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

describe("polyph command", () => {
  let dir: string | undefined;

  afterEach(async () => {
    if (dir) await fs.rm(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("runs once through the link that npm creates", async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "polyph-bin-"));
    const link = path.join(dir, "polyph");
    await fs.symlink(path.resolve(import.meta.dirname, "../../bin/polyph.mjs"), link);

    const { stdout } = await promisify(execFile)("node", [link, "check", dir]);

    expect(stdout.match(/files checked/g)).toHaveLength(1);
  });
});
