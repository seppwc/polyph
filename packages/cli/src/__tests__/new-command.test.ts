import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli, type CliRuntime, type PolyphTestReport } from "../index";

describe("@polyph/cli polyph new", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it.each([
    ["missing name", ["new"], "Missing component name"],
    ["unknown option", ["new", "TodoCard", "--bogus"], "Unknown option: --bogus"],
    ["missing --dir value", ["new", "TodoCard", "--dir"], "Missing value for --dir"],
    ["invalid identifier", ["new", "123Invalid"], "Invalid component name"],
  ])("returns 1 on %s", async (_label, argv, expectedError) => {
    const tmpDir = await createTempDir();
    const { runtime, stderr } = createCliRuntime(tmpDir);

    const exitCode = await runCli(argv, runtime);

    expect(exitCode).toBe(1);
    expect(stderr[0]).toContain(expectedError);
  });

  it("scaffolds Name.polyph.tsx with valid props, states, view, and examples", async () => {
    const tmpDir = await createTempDir();
    const { runtime, stdout } = createCliRuntime(tmpDir);

    const exitCode = await runCli(["new", "TodoCard"], runtime);

    expect(exitCode).toBe(0);
    expect(stdout[0]).toContain("TodoCard.polyph.tsx");
    const content = await fs.readFile(
      path.join(tmpDir, "TodoCard.polyph.tsx"),
      "utf8",
    );
    expect(content).toContain('component("TodoCard"');
    expect(content).toContain("props:");
    expect(content).toContain("states:");
    expect(content).toContain("view:");
    expect(content).toContain("examples:");
  });

  it("normalizes kebab-case names and creates nested --dir directories", async () => {
    const tmpDir = await createTempDir();
    const { runtime, stdout } = createCliRuntime(tmpDir);

    const exitCode = await runCli(
      ["new", "todo-card", "--dir", "src/components", "--json"],
      runtime,
    );

    expect(exitCode).toBe(0);
    const parsed = JSON.parse(stdout[0]!) as {
      created: boolean;
      component: string;
      file: string;
    };
    expect(parsed.created).toBe(true);
    expect(parsed.component).toBe("TodoCard");
    expect(parsed.file).toBe(
      path.join(tmpDir, "src", "components", "TodoCard.polyph.tsx"),
    );
  });

  it("refuses to overwrite an existing file unless --force is passed", async () => {
    const tmpDir = await createTempDir();
    const targetFile = path.join(tmpDir, "TodoCard.polyph.tsx");
    await fs.writeFile(targetFile, "// custom", "utf8");
    const { runtime: firstRuntime, stderr } = createCliRuntime(tmpDir);

    const firstCode = await runCli(["new", "TodoCard"], firstRuntime);

    expect(firstCode).toBe(1);
    expect(stderr[0]).toContain("File already exists");

    const { runtime: secondRuntime } = createCliRuntime(tmpDir);
    const secondCode = await runCli(
      ["new", "TodoCard", "--force"],
      secondRuntime,
    );
    expect(secondCode).toBe(0);
    const updated = await fs.readFile(targetFile, "utf8");
    expect(updated).toContain('component("TodoCard"');
  });

  it("produces a scaffolded component that passes polyph check --strict and polyph test", async () => {
    const tmpDir = await createTempDir();
    const { runtime: newRuntime } = createCliRuntime(tmpDir);
    const newCode = await runCli(["new", "CounterCard"], newRuntime);
    expect(newCode).toBe(0);

    const { runtime: checkRuntime, stdout: checkOut } = createCliRuntime(tmpDir);
    const checkCode = await runCli(["check", tmpDir, "--strict"], checkRuntime);
    expect(checkCode).toBe(0);
    expect(checkOut[0]).toContain("1 file checked, 0 diagnostics");

    const { runtime: testRuntime, stdout: testOut } = createCliRuntime(tmpDir);
    const testCode = await runCli(["test", tmpDir, "--json"], testRuntime);
    expect(testCode).toBe(0);
    const report = JSON.parse(testOut[0]!) as PolyphTestReport;
    expect(report.status).toBe("pass");
    expect(report.summary.passed).toBe(2);
    expect(report.summary.failed).toBe(0);
  });

  async function createTempDir(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "polyph-new-"));
    tempDirs.push(dir);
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
