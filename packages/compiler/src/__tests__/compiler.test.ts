import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli, type CliRuntime } from "../cli";
import { checkCode, compileCode, compileFile } from "../core/compile";
import { checkFile } from "../core/node-fs";
import {
  formatDiagnostic,
  formatDiagnostics,
  formatDiagnosticsJson,
} from "../core/format";
import { PolyphCompileError } from "../core/types";

describe("@polyph/compiler single-file diagnostics and compilation", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it("produces 0 diagnostics and compiles a valid *.polyph.tsx component with v3 source map", async () => {
    const code = `
import { component, defineApi, Each, query, t } from "polyph";

const Todo = t.object({
  id: t.string(),
  title: t.string(),
});

export const listTodos = defineApi.read({
  args: t.object({}),
  returns: t.array(Todo),
  run: async () => {
    const res = await fetch("/api/todos");
    return res.json();
  },
});

export const TodoList = component("TodoList", {
  initial: "idle",
  ctx: { count: 0 },
  states: {
    idle: {
      on: {
        inc: { assign: (ctx) => ({ count: ctx.count + 1 }) },
      },
    },
  },
  view: ({ ctx, on, send }) => {
    const todos = query(listTodos, {});
    return (
      <div>
        <span>{ctx.count}</span>
        <button onClick={on("inc")}>Inc</button>
        <button onClick={() => send("inc")}>Inc2</button>
        {todos.match({
          loading: () => <p>Loading...</p>,
          error: (err, retry) => <button onClick={retry}>{err.message}</button>,
          ready: (items) => (
            <ul>
              <Each items={items} key={(item) => item.id}>
                {(item) => <li>{item.title}</li>}
              </Each>
            </ul>
          ),
        })}
      </div>
    );
  },
});
`;

    const result = await compileFile(code, "/virtual/TodoList.polyph.tsx");

    expect(result.diagnostics).toEqual([]);
    expect(result.code).toContain("polyph/dom");
    expect(result.code).toContain("_$template(");
    expect(result.code).not.toContain("<Each");
    expect(result.map?.version).toBe(3);
    expect(result.map?.sources).toEqual([
      path.resolve("/virtual/TodoList.polyph.tsx"),
    ]);
    expect(result.map?.sourcesContent?.[0]).toBe(code);
  });

  it("throws PolyphCompileError when compileFile encounters error diagnostics", async () => {
    const code = `
import { component } from "polyph";
export const Bad = component("Bad", {
  view: ({ send }) => <button onClick={send("x")}>X</button>,
});
`;

    await expect(
      compileFile(code, "/virtual/Throw.polyph.tsx"),
    ).rejects.toBeInstanceOf(PolyphCompileError);
  });

  it("returns compiled code and diagnostics without throwing when failOnError is false", async () => {
    const code = `
import { component } from "polyph";
export const Bad = component("Bad", {
  view: ({ send }) => <button onClick={send("x")}>X</button>,
});
`;

    const result = await compileCode(code, "/virtual/NoThrow.polyph.tsx", {
      failOnError: false,
    });

    expect(result.diagnostics.map((d) => d.code)).toEqual(["POLYPH406"]);
    expect(result.code).toContain("_$template(");
  });

  it("omits source map and uses custom domModuleName when configured", async () => {
    const code = `
import { component } from "polyph";
export const Simple = component("Simple", {
  view: () => <div>ok</div>,
});
`;

    const result = await compileCode(code, "/virtual/Simple.polyph.tsx", {
      sourceMap: false,
      domModuleName: "custom-dom/runtime",
    });

    expect(result.map).toBeNull();
    expect(result.code).toContain("custom-dom/runtime");
  });

  it("emits POLYPH101 when Babel codegen fails during compileCode with failOnError false", async () => {
    const brokenCode = `import { component } from "polyph";
export const Broken = component("Broken", {
  view: () => <div><span></div>,
});
`;

    let caught: unknown;
    try {
      await compileCode(brokenCode, "/virtual/BabelErr.polyph.tsx", {
        failOnError: false,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(PolyphCompileError);
    expect((caught as PolyphCompileError).diagnostics.map((d) => d.code)).toEqual(
      ["POLYPH100", "POLYPH101"],
    );
  });

  it("reads and checks a *.polyph.tsx file from disk with checkFile", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "polyph-checkfile-"));
    tempDirs.push(tmpDir);
    const filePath = path.join(tmpDir, "Bad.polyph.tsx");
    await fs.writeFile(
      filePath,
      `import { Each } from "polyph";
export const Bad = () => <Each items={[1]}>{(x) => <span>{x}</span>}</Each>;
`,
      "utf8",
    );

    const result = await checkFile(filePath);

    expect(result.file).toBe(filePath);
    expect(result.diagnostics.map((d) => d.code)).toEqual(["POLYPH610"]);
  });
});

describe("diagnostics, formatting, and auto-fix", () => {
  it("emits POLYPH100 with why and docRef for syntax errors", () => {
    const brokenCode = `import { component } from "polyph";
export const Broken = component("Broken", {
  view: () => <div><span></div>,
});
`;

    const { diagnostics } = checkCode(
      brokenCode,
      "/virtual/SyntaxErr.polyph.tsx",
    );

    expect(diagnostics[0]?.code).toBe("POLYPH100");
    expect(diagnostics[0]?.severity).toBe("error");
    expect(diagnostics[0]?.why).toBeTruthy();
    expect(diagnostics[0]?.docRef).toContain("polyphxxx");
  });

  it("formats terminal diagnostic with source snippet, caret, why, and doc", () => {
    const brokenCode = `import { component } from "polyph";
export const Broken = component("Broken", {
  view: () => <div><span></div>,
});
`;
    const { diagnostics } = checkCode(
      brokenCode,
      "/virtual/SyntaxErr.polyph.tsx",
    );

    const terminal = formatDiagnostic(diagnostics[0]!, {
      sourceText: brokenCode,
    });

    expect(terminal).toContain("error POLYPH100:");
    expect(terminal).toContain("^");
    expect(terminal).toContain("why:");
    expect(terminal).toContain("doc:");
  });

  it("formats terminal diagnostic without source snippet when sourceText is omitted", () => {
    const code = `import { Each } from "polyph";
export const List = () => <Each items={[1]}>{(n) => <span>{n}</span>}</Each>;
`;
    const { diagnostics } = checkCode(code, "/virtual/NoSource.polyph.tsx");

    const terminal = formatDiagnostic(diagnostics[0]!);

    expect(terminal).toContain("error POLYPH610:");
    expect(terminal).not.toContain(" | ");
    expect(terminal).toContain("why:");
    expect(terminal).toContain("doc:");
  });

  it("formats diagnostics as pretty or compact JSON", () => {
    const code = `import { Each } from "polyph";
export const List = () => <Each items={[1]}>{(n) => <span>{n}</span>}</Each>;
`;
    const { diagnostics } = checkCode(code, "/virtual/JsonFmt.polyph.tsx");

    const prettyJson = formatDiagnosticsJson(diagnostics, true);
    const compactJson = formatDiagnosticsJson(diagnostics, false);

    expect(prettyJson).toContain("\n");
    expect(compactJson).not.toContain("\n");
    expect(JSON.parse(compactJson)).toHaveLength(1);
  });

  it("provides auto-applicable fix payloads that resolve all diagnostics when applied", () => {
    const code = `import { component } from "polyph";
export const Bad = component("Bad", {
  initial: "idle",
  states: {
    idle: {
      on: {
        go: { cond: () => true, target: "idle" },
      },
    },
  },
  view: ({ send }) => <button onClick={send("go")}>Go</button>,
});
`;
    const { diagnostics } = checkCode(code, "/virtual/AutoFix.polyph.tsx");
    expect(diagnostics.map((d) => d.code)).toEqual([
      "POLYPH560",
      "POLYPH560",
      "POLYPH406",
    ]);
    expect(diagnostics.map((d) => d.fix?.replacement)).toEqual([
      "guard",
      "to",
      'on("go")',
    ]);

    const sorted = [...diagnostics].sort((a, b) => {
      const aStart = a.fix?.span?.start ?? a.span.start;
      const bStart = b.fix?.span?.start ?? b.span.start;
      return bStart - aStart;
    });
    let patched = code;
    for (const d of sorted) {
      const span = d.fix?.span ?? d.span;
      patched =
        patched.slice(0, span.start) +
        d.fix!.replacement +
        patched.slice(span.end);
    }

    const recheck = checkCode(patched, "/virtual/AutoFix.polyph.tsx");
    expect(recheck.diagnostics).toEqual([]);
  });

  it("includes fix hint in formatted diagnostic output", () => {
    const code = `import { component } from "polyph";
export const Bad = component("Bad", {
  initial: "idle",
  states: { idle: { on: { go: {} } } },
  view: ({ send }) => <button onClick={send("go")}>Go</button>,
});
`;
    const { diagnostics } = checkCode(code, "/virtual/FixFmt.polyph.tsx");

    const formatted = formatDiagnostics(diagnostics, {
      sourceByFile: { [diagnostics[0]!.file]: code },
    });

    expect(formatted).toContain("fix:");
    expect(formatted).toContain('on("go")');
  });
});

describe("polyph check CLI", () => {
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
