import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runCli } from "../cli";
import { checkCode, compileFile } from "../core/compile";
import {
  formatDiagnostic,
  formatDiagnostics,
  formatDiagnosticsJson,
} from "../core/format";
import { PolyphCompileError } from "../core/types";

describe("@polyph/compiler single-file diagnostics and compilation", () => {
  it("produces 0 diagnostics and compiles a valid *.polyph.tsx component with source map", async () => {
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
    expect(result.map).not.toBeNull();
    expect(result.map?.version).toBe(3);
    expect(result.map?.sources).toEqual([
      path.resolve("/virtual/TodoList.polyph.tsx"),
    ]);
    expect(result.map?.sourcesContent?.[0]).toBe(code);
  });

  it("reports POLYPH404 for direct ctx or stores mutation", () => {
    const code = `
import { component } from "@polyph/core";
export const Bad = component("Bad", {
  initial: "idle",
  ctx: { count: 0 },
  states: {
    idle: {
      on: {
        inc: {
          assign: (ctx) => {
            ctx.count = 1;
            ctx.count++;
            return { count: ctx.count };
          },
        },
      },
    },
  },
  view: () => <div />,
});
`;
    const { diagnostics } = checkCode(code, "/virtual/Bad404.polyph.tsx");
    const codes = diagnostics.map((d) => d.code);
    expect(codes).toEqual(["POLYPH404", "POLYPH404"]);
  });

  it("reports POLYPH405 for raw fetch outside defineApi run", () => {
    const code = `
import { component } from "@polyph/core";
export const Bad = component("Bad", {
  view: () => {
    fetch("/api/todos");
    return <div />;
  },
});
`;
    const { diagnostics } = checkCode(code, "/virtual/Bad405.polyph.tsx");
    expect(diagnostics.map((d) => d.code)).toEqual(["POLYPH405"]);
  });

  it("reports POLYPH406 for send() evaluated directly in JSX expression", () => {
    const code = `
import { component } from "@polyph/core";
export const Bad = component("Bad", {
  initial: "idle",
  states: { idle: { on: { inc: {} } } },
  view: ({ send }) => <button onClick={send("inc")}>Go</button>,
});
`;
    const { diagnostics } = checkCode(code, "/virtual/Bad406.polyph.tsx");
    expect(diagnostics.map((d) => d.code)).toEqual(["POLYPH406"]);
  });

  it("reports POLYPH410 for invoke block missing onError", () => {
    const code = `
import { component } from "@polyph/core";
export const Bad = component("Bad", {
  initial: "loading",
  states: {
    loading: {
      invoke: {
        src: async () => 1,
        onDone: { to: "ready" },
      },
    },
    ready: {},
  },
  view: () => <div />,
});
`;
    const { diagnostics } = checkCode(code, "/virtual/Bad410.polyph.tsx");
    expect(diagnostics.map((d) => d.code)).toEqual(["POLYPH410"]);
  });

  it("reports POLYPH510 for incomplete query .match() and POLYPH511 for write endpoint in query()", () => {
    const code = `
import { component, defineApi, query, t } from "@polyph/core";

const saveItem = defineApi.write({
  args: t.object({}),
  returns: t.object({ ok: t.boolean() }),
  run: async () => ({ ok: true }),
});

export const Bad = component("Bad", {
  view: () => {
    const res = query(saveItem, {});
    return res.match({
      loading: () => <p>Loading</p>,
      ready: () => <p>Done</p>,
    });
  },
});
`;
    const { diagnostics } = checkCode(code, "/virtual/Bad51x.polyph.tsx");
    expect(diagnostics.map((d) => d.code)).toEqual(["POLYPH511", "POLYPH510"]);
  });

  it("reports POLYPH560 for React hooks, .map() JSX, and XState habits", () => {
    const code = `
import { useState } from "react";
import { component } from "@polyph/core";

export const Bad = component("Bad", {
  initial: "idle",
  context: { items: ["a"] },
  states: {
    idle: {
      on: {
        go: {
          cond: () => true,
          target: "idle",
        },
      },
    },
  },
  view: ({ ctx }) => {
    const [x] = useState(0);
    return (
      <ul>
        {ctx.items.map((item) => (
          <li>{item}</li>
        ))}
      </ul>
    );
  },
});
`;
    const { diagnostics } = checkCode(code, "/virtual/Bad560.polyph.tsx");
    expect(diagnostics.length).toBeGreaterThanOrEqual(5);
    expect(diagnostics.every((d) => d.code === "POLYPH560")).toBe(true);
  });

  it("reports POLYPH610 for <Each> missing key prop and POLYPH730 for routes() missing notFound", () => {
    const code = `
import { Each } from "@polyph/core";
export const list = <Each items={[1, 2]}>{(n) => <span>{n}</span>}</Each>;
export const appRoutes = routes({ home: { path: "/" } });
`;
    const { diagnostics } = checkCode(code, "/virtual/Bad610_730.polyph.tsx");
    expect(diagnostics.map((d) => d.code)).toEqual(["POLYPH610", "POLYPH730"]);
  });

  it("throws PolyphCompileError when compileFile encounters error diagnostics", async () => {
    const code = `
import { component } from "@polyph/core";
export const Bad = component("Bad", {
  view: ({ send }) => <button onClick={send("x")}>X</button>,
});
`;
    await expect(
      compileFile(code, "/virtual/Throw.polyph.tsx"),
    ).rejects.toBeInstanceOf(PolyphCompileError);
  });
});

describe("polyph check CLI", () => {
  let tmpDir: string;

  afterEach(async () => {
    vi.restoreAllMocks();
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("checks *.polyph.tsx files and supports --json output", async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "polyph-cli-"));
    const goodFile = path.join(tmpDir, "Good.polyph.tsx");
    await fs.writeFile(
      goodFile,
      `import { component } from "@polyph/core";
export const Good = component("Good", { view: () => <p>ok</p> });
`,
      "utf8",
    );

    const stdout: string[] = [];
    const stderr: string[] = [];
    const runtime = {
      stdout: (msg: string) => stdout.push(msg),
      stderr: (msg: string) => stderr.push(msg),
      cwd: () => tmpDir,
    };

    const exitOk = await runCli(["check", tmpDir], runtime);
    expect(exitOk).toBe(0);
    expect(stdout[0]).toContain("1 file checked, 0 diagnostics");

    const badFile = path.join(tmpDir, "Bad.polyph.tsx");
    await fs.writeFile(
      badFile,
      `import { Each } from "@polyph/core";
export const Bad = () => <Each items={[1]}>{(x) => <span>{x}</span>}</Each>;
`,
      "utf8",
    );

    stdout.length = 0;
    const exitFail = await runCli(["check", tmpDir, "--json"], runtime);
    expect(exitFail).toBe(1);
    const parsed = JSON.parse(stdout[0]!) as Array<{ code: string; file: string }>;
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.code).toBe("POLYPH610");
    expect(parsed[0]?.file).toBe(badFile);
  });

  it("emits POLYPH100 for syntax errors and formats terminal + JSON output", async () => {
    const brokenCode = `import { component } from "@polyph/core";
export const Broken = component("Broken", {
  view: () => <div><span></div>,
});
`;
    const { diagnostics } = checkCode(brokenCode, "/virtual/SyntaxErr.polyph.tsx");
    expect(diagnostics.length).toBeGreaterThanOrEqual(1);
    expect(diagnostics[0]?.code).toBe("POLYPH100");
    expect(diagnostics[0]?.severity).toBe("error");
    expect(diagnostics[0]?.why).toBeTruthy();
    expect(diagnostics[0]?.docRef).toContain("polyphxxx");

    await expect(
      compileFile(brokenCode, "/virtual/SyntaxErr.polyph.tsx"),
    ).rejects.toBeInstanceOf(PolyphCompileError);

    const terminal = formatDiagnostic(diagnostics[0]!, {
      sourceText: brokenCode,
    });
    expect(terminal).toContain("error POLYPH100:");
    expect(terminal).toContain("why:");
    expect(terminal).toContain("doc:");
    expect(terminal).toContain("^");

    const json = formatDiagnosticsJson(diagnostics);
    const parsed = JSON.parse(json) as Array<{ code: string }>;
    expect(parsed[0]?.code).toBe("POLYPH100");
  });

  it("provides actionable fix payloads that can be auto-applied", () => {
    const code = `import { component } from "@polyph/core";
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

    for (const d of diagnostics) {
      expect(d.fix).toBeDefined();
      expect(d.fix?.target).toBeTruthy();
      expect(d.fix?.replacement).toBeTruthy();
      expect(d.docRef).toContain("docs/spec/mvp.md");
    }

    // Apply fixes in reverse offset order using fix.span ?? diagnostic.span
    let patched = code;
    const sorted = [...diagnostics].sort((a, b) => {
      const aStart = a.fix?.span?.start ?? a.span.start;
      const bStart = b.fix?.span?.start ?? b.span.start;
      return bStart - aStart;
    });

    for (const d of sorted) {
      const span = d.fix?.span ?? d.span;
      patched =
        patched.slice(0, span.start) +
        d.fix!.replacement +
        patched.slice(span.end);
    }

    const recheck = checkCode(patched, "/virtual/AutoFix.polyph.tsx");
    expect(recheck.diagnostics).toEqual([]);

    const formatted = formatDiagnostics(diagnostics, {
      sourceByFile: {
        [diagnostics[0]!.file]: code,
      },
    });
    expect(formatted).toContain("fix:");
    expect(formatted).toContain('on("go")');
  });
});
