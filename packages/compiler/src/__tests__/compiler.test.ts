import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkCode, compileCode, compileFile } from "../core/compile";
import { createAnalyzer } from "../analysis/program";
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

  it("sees changes to an imported source file between analyses", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "polyph-analyzer-"));
    tempDirs.push(dir);
    const importedPath = path.join(dir, "value.ts");
    const code = `import { value } from "./value"; export const copy = value;`;
    const analyzer = createAnalyzer();
    await fs.writeFile(importedPath, "export const value = 1;");
    analyzer.analyze(path.join(dir, "copy.ts"), code);

    await fs.writeFile(importedPath, "export const value = 2;");
    await fs.utimes(importedPath, 2_000_000_000, 2_000_000_000);
    const { program } = analyzer.analyze(path.join(dir, "copy.ts"), code);

    expect(program.getSourceFile(importedPath)?.text).toBe(
      "export const value = 2;",
    );
  });

  it("produces 0 diagnostics and compiles a valid *.polyph.tsx component with v3 source map", async () => {
    const code = `
import { component, Each, query, t } from "polyph";

const Todo = t.object({
  id: t.string(),
  title: t.string(),
});

export const listTodos = query.read({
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
  events: { inc: null },
  states: {
    idle: {
      on: {
        inc: { assign: (ctx) => ({ count: ctx.count + 1 }) },
      },
    },
  },
  queries: { todos: listTodos.from(() => ({})) },
  view: ({ ctx, queries, send }) => {
    return (
      <div>
        <span>{ctx.count}</span>
        <button onClick={() => send("inc")}>Inc</button>
        {queries.todos.match({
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
  events: { x: null },
  initial: "idle",
  states: { idle: { on: { x: {} } } },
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
  events: { x: null },
  initial: "idle",
  states: { idle: { on: { x: {} } } },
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
    expect(diagnostics[0]?.docRef).toContain("diagnostics#polyph100");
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
  events: { go: null },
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
      '() => send("go")',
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
  events: { go: null },
  initial: "idle",
  states: { idle: { on: { go: {} } } },
  view: ({ send }) => <button onClick={send("go")}>Go</button>,
});
`;
    const { diagnostics } = checkCode(code, "/virtual/FixFmt.polyph.tsx");

    const formatted = formatDiagnostics(diagnostics, {
      sourceByFile: { [diagnostics[0]!.file]: code },
    });

    expect(formatted).toContain("fix (safe):");
    expect(formatted).toContain('() => send("go")');
  });

  it("flags React JSX attribute habits (dangerouslySetInnerHTML, className, htmlFor, onChange, camelCase SVG)", () => {
    const code = `import { component } from "polyph";
export const ReactAttrs = component("ReactAttrs", {
  events: { update: null, toggle: null },
  initial: "idle",
  states: { idle: { on: { update: {}, toggle: {} } } },
  view: ({ send }) => (
    <form className="box">
      <label htmlFor="name">Name</label>
      <input id="name" type="text" onChange={(e) => send("update", e.currentTarget.value)} />
      <input type="checkbox" aria-label="Done" onChange={() => send("toggle")} />
      <div dangerouslySetInnerHTML={{ __html: "<p>hi</p>" }} />
      <svg viewBox="0 0 10 10">
        <path fillRule="evenodd" d="M0 0h10v10H0z" />
      </svg>
    </form>
  ),
});
`;
    const { diagnostics } = checkCode(code, "/virtual/ReactAttrs.polyph.tsx");
    expect(diagnostics.map((d) => d.code)).toEqual([
      "POLYPH560",
      "POLYPH560",
      "POLYPH560",
      "POLYPH560",
      "POLYPH560",
    ]);
    expect(diagnostics.map((d) => d.severity)).toEqual([
      "warning",
      "warning",
      "warning",
      "error",
      "warning",
    ]);
    expect(diagnostics.map((d) => d.fix?.replacement)).toEqual([
      "class",
      "for",
      "onInput",
      "innerHTML",
      "fill-rule",
    ]);
  });

  it("does not report POLYPH310 for redirect properties outside machine states", () => {
    const code = `
import { component } from "polyph";

export const Page = component("Page", {
  initial: "idle",
  ctx: { redirect: "/home" },
  events: { reset: null },
  states: {
    idle: {
      on: {
        reset: { assign: () => ({ redirect: "/reset" }) },
      },
    },
  },
  view: ({ ctx }) => <span>{ctx.redirect}</span>,
});
`;

    const { diagnostics } = checkCode(code, "NonStateRedirect.polyph.tsx");

    expect(diagnostics).toEqual([]);
  });

  it("reports POLYPH310 for raw URL strings in state.redirect method shorthand, nested returns, and ternaries", () => {
    const code = `
import { component, route, routes } from "polyph";

const Home = component("Home", {
  view: () => <span>Home</span>,
});

export const appRoutes = routes({
  home: route("/", { component: Home }),
  notFound: route("*", { component: Home }),
});

export const A = component("A", {
  initial: "idle",
  ctx: { ok: true },
  states: {
    idle: {
      redirect() {
        return "/home";
      },
    },
  },
  view: () => <span>A</span>,
});

export const B = component("B", {
  initial: "idle",
  ctx: { ok: true },
  states: {
    idle: {
      redirect: (ctx) => {
        if (ctx.ok) return "/home";
        return appRoutes.home();
      },
    },
  },
  view: () => <span>B</span>,
});

export const C = component("C", {
  initial: "idle",
  ctx: { ok: true },
  states: {
    idle: {
      redirect: (ctx) => (ctx.ok ? "/home" : appRoutes.home()),
    },
  },
  view: () => <span>C</span>,
});
`;

    const { diagnostics } = checkCode(code, "StateRedirectStrings.polyph.tsx");

    expect(diagnostics.map((d) => d.code)).toEqual([
      "POLYPH310",
      "POLYPH310",
      "POLYPH310",
    ]);
  });

  it("validates guard redirect(routeName, params?) for unknown routes, missing params, and redirect loops", () => {
    const code = `
import { component, route, routes, t } from "polyph";

const Page = component("Page", {
  view: () => <span>Page</span>,
});

export const appRoutes = routes({
  a: route("/a", {
    component: Page,
    guard: ({ redirect }) => redirect("b"),
  }),
  b: route("/b", {
    component: Page,
    guard: ({ redirect }) => redirect("a"),
  }),
  c: route("/c", {
    component: Page,
    guard: ({ redirect }) => redirect("missing"),
  }),
  d: route("/d", {
    component: Page,
    guard: ({ redirect }) => redirect("detail"),
  }),
  detail: route("/todos/:id", {
    params: t.object({ id: t.string() }),
    component: Page,
  }),
  notFound: route("*", { component: Page }),
});
`;

    const { diagnostics } = checkCode(code, "GuardRedirectValidation.polyph.tsx");

    expect(diagnostics.map((d) => d.code)).toEqual([
      "POLYPH720",
      "POLYPH310",
      "POLYPH310",
    ]);
  });

  it("enforces .from() binding rules for queries and invoke.run (POLYPH402, POLYPH511, POLYPH512)", () => {
    const code = `
import { component, query, t } from "polyph";

const listAll = query.read({
  returns: t.array(t.string()),
  run: async () => ["a"],
});

const getOne = query.read({
  args: t.object({ id: t.string() }),
  returns: t.string(),
  run: async ({ id }) => id,
});

const saveItem = query.write({
  args: t.object({ id: t.string() }),
  returns: t.boolean(),
  run: async () => true,
});

export const ValidBare = component("ValidBare", {
  queries: { all: listAll },
  view: ({ queries }) =>
    queries.all.match({
      loading: () => <p>Loading</p>,
      error: (e, retry) => <button onClick={retry}>{e.message}</button>,
      ready: (items) => <p>{items.length}</p>,
    }),
});

export const InvalidWriteInQueries = component("InvalidWriteInQueries", {
  queries: {
    bad: saveItem.from(() => ({ id: "1" })),
  },
  view: () => <p>x</p>,
});

export const InvalidBareWithArgs = component("InvalidBareWithArgs", {
  queries: {
    one: getOne,
  },
  initial: "saving",
  states: {
    saving: {
      invoke: {
        run: saveItem,
        onDone: { to: "saving" },
        onError: { to: "saving" },
      },
    },
  },
  view: () => <p>x</p>,
});

export const InvalidNullAndRunInInvoke = component("InvalidNullAndRunInInvoke", {
  initial: "a",
  states: {
    a: {
      invoke: {
        run: saveItem.from(() => null),
        onDone: { to: "b" },
        onError: { to: "a" },
      },
    },
    b: {
      invoke: {
        run: () => saveItem.run({ id: "1" }),
        onDone: { to: "b" },
        onError: { to: "b" },
      },
    },
  },
  view: () => <p>x</p>,
});
`;

    const { diagnostics } = checkCode(code, "EndpointBindings.polyph.tsx");
    expect(diagnostics.map((d) => d.code)).toEqual([
      "POLYPH511",
      "POLYPH512",
      "POLYPH512",
      "POLYPH512",
      "POLYPH402",
    ]);
  });

  it("allows mutating variables named ctx or stores that are not machine values", () => {
    const code = `
import { component } from "polyph";

function draw(ctx: { fillStyle: string }) {
  ctx.fillStyle = "red";
}

export const stores: string[] = [];
stores.push("main");

export const Chart = component("Chart", {
  ctx: { count: 0 },
  view: () => {
    const options = {
      draw: (ctx: { fillStyle: string }) => {
        ctx.fillStyle = "blue";
      },
    };
    options.draw({ fillStyle: "" });
    draw({ fillStyle: "" });
    return <canvas />;
  },
});
`;

    const { diagnostics } = checkCode(code, "Chart.polyph.tsx");

    expect(diagnostics).toEqual([]);
  });

  it("reports POLYPH404 for machine ctx destructured inside a callback", () => {
    const code = `
import { component } from "polyph";

export const Counter = component("Counter", {
  ctx: { count: 0 },
  view: (view) => {
    const { ctx } = view;
    const reset = () => {
      ctx.count = 0;
    };
    return <button onClick={() => reset()}>Reset</button>;
  },
});
`;

    const { diagnostics } = checkCode(code, "Counter.polyph.tsx");

    expect(diagnostics.map((d) => d.code)).toEqual(["POLYPH404"]);
  });

  it("analyzes preloaded files with one shared program", () => {
    const analyzer = createAnalyzer();
    analyzer.preload([
      { fileName: "First.polyph.tsx", code: "export const first = 1;" },
      { fileName: "Second.polyph.tsx", code: "export const second = 2;" },
    ]);

    const first = analyzer.analyze("First.polyph.tsx", "export const first = 1;");
    const second = analyzer.analyze(
      "Second.polyph.tsx",
      "export const second = 2;",
    );

    expect(first.program).toBe(second.program);
    expect(second.sourceFile.text).toBe("export const second = 2;");
  });

  it("analyzes the given code when it differs from the preloaded file", () => {
    const analyzer = createAnalyzer();
    analyzer.preload([
      { fileName: "First.polyph.tsx", code: "export const first = 1;" },
    ]);

    const { sourceFile } = analyzer.analyze(
      "First.polyph.tsx",
      "export const renamed = 1;",
    );

    expect(sourceFile.text).toBe("export const renamed = 1;");
  });
});
