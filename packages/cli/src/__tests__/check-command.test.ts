import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli, type CliRuntime } from "../index";

describe("@polyph/cli polyph check", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it.each([
    ["empty args", []],
    ["--help flag", ["check", "--help"]],
    ["-h flag", ["-h"]],
  ])("prints usage and returns 0 for %s", async (_label, argv) => {
    const { runtime, stdout } = createCliRuntime(process.cwd());

    const exitCode = await runCli(argv, runtime);

    expect(exitCode).toBe(0);
    expect(stdout[0]).toContain("Usage:");
  });

  it.each([
    ["unknown command", ["build"], "Unknown command: build"],
    ["unknown option", ["check", "--bogus"], "Unknown option: --bogus"],
  ])("prints error to stderr and returns 1 for %s", async (_label, argv, msg) => {
    const { runtime, stderr } = createCliRuntime(process.cwd());

    const exitCode = await runCli(argv, runtime);

    expect(exitCode).toBe(1);
    expect(stderr[0]).toContain(msg);
  });

  it("checks *.polyph.tsx files in a directory and reports 0 diagnostics", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-cli-ok-");
    await fs.writeFile(
      path.join(tmpDir, "Good.polyph.tsx"),
      `import { component } from "polyph";
export const Good = component("Good", { view: () => <p>ok</p> });
`,
      "utf8",
    );
    const { runtime, stdout } = createCliRuntime(tmpDir);

    const exitCode = await runCli(["check", tmpDir], runtime);

    expect(exitCode).toBe(0);
    expect(stdout[0]).toContain("1 file checked, 0 diagnostics");
  });

  it("defaults to runtime.cwd() when no target path is passed", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-cli-cwd-");
    await fs.writeFile(
      path.join(tmpDir, "Good.polyph.tsx"),
      `import { component } from "polyph";
export const Good = component("Good", { view: () => <p>ok</p> });
`,
      "utf8",
    );
    const { runtime, stdout } = createCliRuntime(tmpDir);

    const exitCode = await runCli(["check"], runtime);

    expect(exitCode).toBe(0);
    expect(stdout[0]).toContain("1 file checked, 0 diagnostics");
  });

  it("ignores node_modules and dist directories when scanning for *.polyph.tsx", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-cli-ignore-");
    const ignored = path.join(tmpDir, "node_modules", "pkg");
    await fs.mkdir(ignored, { recursive: true });
    await fs.writeFile(
      path.join(ignored, "Bad.polyph.tsx"),
      `import { Each } from "polyph";
export const Bad = () => <Each items={[1]}>{(x) => <span>{x}</span>}</Each>;
`,
      "utf8",
    );
    const { runtime, stdout } = createCliRuntime(tmpDir);

    const exitCode = await runCli(["check", tmpDir], runtime);

    expect(exitCode).toBe(0);
    expect(stdout[0]).toContain("0 files checked, 0 diagnostics");
  });

  it("outputs JSON diagnostics to stdout and returns 1 when errors exist", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-cli-json-");
    const badFile = path.join(tmpDir, "Bad.polyph.tsx");
    await fs.writeFile(
      badFile,
      `import { Each } from "polyph";
export const Bad = () => <Each items={[1]}>{(x) => <span>{x}</span>}</Each>;
`,
      "utf8",
    );
    const { runtime, stdout } = createCliRuntime(tmpDir);

    const exitCode = await runCli(["check", tmpDir, "--json"], runtime);

    expect(exitCode).toBe(1);
    const parsed = JSON.parse(stdout[0]!) as Array<{ code: string; file: string }>;
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.code).toBe("POLYPH610");
    expect(parsed[0]?.file).toBe(badFile);
  });

  it("outputs human-readable diagnostics to stderr and returns 1 without --json", async () => {
    const tmpDir = await createTempDir(tempDirs, "polyph-cli-err-");
    await fs.writeFile(
      path.join(tmpDir, "Bad.polyph.tsx"),
      `import { Each } from "polyph";
export const Bad = () => <Each items={[1]}>{(x) => <span>{x}</span>}</Each>;
`,
      "utf8",
    );
    const { runtime, stderr } = createCliRuntime(tmpDir);

    const exitCode = await runCli(["check", tmpDir], runtime);

    expect(exitCode).toBe(1);
    expect(stderr[0]).toContain("error POLYPH610:");
  });

  async function createTempDir(
    registry: string[],
    prefix: string,
  ): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
    registry.push(dir);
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
