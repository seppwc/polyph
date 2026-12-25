import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  McpServer,
  mergeAgentsFile,
  runCli,
  type CliRuntime,
  type McpTool,
  type PolyphDigest,
  type PolyphTestReport,
} from "../index";

const EDITOR = `import { component, mock, query, t } from "polyph";
const save = query.write({ args: t.string(), returns: t.string(), run: async (name) => name });
export const Editor = component("Editor", {
  props: { label: t.string() },
  events: { save: t.string({ min: 1 }), again: null },
  initial: "editing",
  states: {
    editing: { on: { save: { to: "saving" } } },
    saving: { invoke: { run: save.from(({ event }) => event), onDone: { to: "saved" }, onError: { to: "failed" } } },
    saved: {},
    failed: { on: { again: { to: "editing" } } },
  },
  view: ({ state }) => <p>{state}</p>,
  examples: [
    {
      name: "saves",
      props: { label: "Name" },
      mocks: [mock(save, "Ada")],
      steps: [{ send: "save", payload: "Ada" }],
      expect: { state: "saved" },
    },
  ],
});
`;

describe("commands for agents", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it("check --fix writes safe fixes and reports what is left", async () => {
    const dir = await createApp({
      "Save.polyph.tsx": `import { component } from "polyph";
export const Save = component("Save", {
  events: { save: null },
  initial: "idle",
  states: { idle: { on: { save: { to: "savng" } } }, saving: {} },
  view: ({ send }) => <button onClick={() => send("save")}>Save</button>,
});
`,
    });
    const { runtime, stdout } = createRuntime(dir);

    const exitCode = await runCli(["check", "--fix"], runtime);

    expect(exitCode).toBe(0);
    expect(stdout[0]).toBe("polyph check: fixed 1 problem.");
    expect(await fs.readFile(path.join(dir, "Save.polyph.tsx"), "utf8")).toContain(
      '{ to: "saving" }',
    );
  });

  it("check without --fix leaves files alone", async () => {
    const code = `import { component } from "polyph";
export const A = component("A", { initial: "idel", states: { idle: {} }, view: () => <p /> });
`;
    const dir = await createApp({ "A.polyph.tsx": code });

    const exitCode = await runCli(["check"], createRuntime(dir).runtime);

    expect(exitCode).toBe(1);
    expect(await fs.readFile(path.join(dir, "A.polyph.tsx"), "utf8")).toBe(code);
  });

  it.each([
    ["a known code", ["explain", "polyph420"], 0, "Value in view that never updates"],
    ["no code", ["explain"], 0, "POLYPH420  Value in view that never updates"],
    ["an unknown code", ["explain", "POLYPH999"], 1, "Unknown code: POLYPH999"],
  ])("explain answers %s", async (_label, argv, expectedExit, expectedText) => {
    const { runtime, stdout, stderr } = createRuntime(process.cwd());

    const exitCode = await runCli(argv, runtime);

    expect(exitCode).toBe(expectedExit);
    expect([...stdout, ...stderr].join("\n")).toContain(expectedText);
  });

  it("test --suggest drafts an example for each uncovered transition", async () => {
    const dir = await createApp({ "Editor.polyph.tsx": EDITOR });
    const { runtime, stdout } = createRuntime(dir);

    await runCli(["test", "--suggest", "--json"], runtime);

    const { machineCoverage, suggestions } = JSON.parse(stdout[0]!) as PolyphTestReport;
    expect(machineCoverage).toMatchObject([
      { component: "Editor", stateCount: 4, transitionCount: 4, missingStates: ["failed"] },
    ]);
    expect(suggestions?.map(({ covers }) => covers)).toEqual([
      "saving -onError-> failed",
      "failed -again-> editing",
    ]);
    expect(suggestions?.[0]?.code).toMatchInlineSnapshot(`
      "{
        name: "saving: onError",
        props: {"label":"Name"},
        mocks: [mock.error(save, "Request failed")],
        steps: [{ send: "save", payload: "hello" }],
        expect: { state: "failed" },
      },"
    `);
  });

  it("runs a suggested example unchanged when it needs no mock value", async () => {
    const dir = await createApp({ "Editor.polyph.tsx": EDITOR });
    const first = createRuntime(dir);
    await runCli(["test", "--suggest", "--json"], first.runtime);
    const { suggestions } = JSON.parse(first.stdout[0]!) as PolyphTestReport;
    await fs.writeFile(
      path.join(dir, "Editor.polyph.tsx"),
      EDITOR.replace("examples: [", `examples: [\n${suggestions!.map(({ code }) => code).join("\n")}`),
    );
    const { runtime, stdout } = createRuntime(dir);

    await runCli(["test", "--suggest"], runtime);

    expect(stdout[0]).toContain("Editor: 4/4 states, 4/4 transitions in examples");
    expect(stdout[0]).toContain("3/3 passed");
  });

  it("test --suggest skips paths where one endpoint must answer in two ways", async () => {
    const dir = await createApp({
      "Load.polyph.tsx": `import { component, query, t } from "polyph";
const load = query.write({ returns: t.string(), run: async () => "ok" });
export const Load = component("Load", {
  events: { retry: null },
  initial: "loading",
  states: {
    loading: { invoke: { run: load, onDone: { to: "ready" }, onError: { to: "failed" } } },
    ready: {},
    failed: { on: { retry: { to: "loading" } } },
  },
  view: ({ state }) => <p>{state}</p>,
});
`,
    });
    const { runtime, stdout } = createRuntime(dir);

    await runCli(["test", "--suggest", "--json"], runtime);

    const { suggestions } = JSON.parse(stdout[0]!) as PolyphTestReport;
    expect(suggestions?.map(({ covers }) => covers)).toEqual([
      "loading -onDone-> ready",
      "loading -onError-> failed",
    ]);
  });

  it("digest describes events, transitions, requests and forms", async () => {
    const dir = await createApp({ "Editor.polyph.tsx": EDITOR });
    const { runtime, stdout } = createRuntime(dir);

    await runCli(["digest"], runtime);

    expect(stdout[0]).toContain("props={label: t.string()}");
    expect(stdout[0]).toContain("events: save: t.string({ min: 1 }), again");
    expect(stdout[0]).toContain("saving -onError-> failed");
  });

  it("digest --for keeps only the file, its imports and the concepts it uses", async () => {
    const dir = await createApp({
      "api.ts": `import { query, t } from "polyph";
export const Todo = t.object({ title: t.string() });
export const listTodos = query.read({ returns: t.array(Todo), run: async () => [] });
`,
      "other.ts": `import { query, t } from "polyph";
export const listUsers = query.read({ returns: t.array(t.string()), run: async () => [] });
`,
      "Todos.polyph.tsx": `import { component } from "polyph";
import { listTodos } from "./api";
export const Todos = component("Todos", { queries: { todos: listTodos }, view: () => <p /> });
`,
    });
    const { runtime, stdout } = createRuntime(dir);

    await runCli(["digest", "--for", "Todos.polyph.tsx", "--json"], runtime);

    const { app, concepts } = JSON.parse(stdout[0]!) as PolyphDigest;
    expect(app.api.map(({ name }) => name)).toEqual(["listTodos"]);
    expect(app.schemas.map(({ name }) => name)).toEqual(["Todo"]);
    expect(app.components[0]?.queries).toEqual({ todos: "listTodos" });
    expect(concepts).toHaveLength(2);
  });

  it("digest --write creates llms.txt and keeps the rest of AGENTS.md", async () => {
    const dir = await createApp({ "AGENTS.md": "# House rules\n\nUse tabs.\n" });
    const { runtime } = createRuntime(dir);

    await runCli(["digest", "--write"], runtime);

    const agents = await fs.readFile(path.join(dir, "AGENTS.md"), "utf8");
    expect(agents).toMatch(/^# House rules\n\nUse tabs\.\n\n<!-- polyph:start -->/);
    expect(await fs.readFile(path.join(dir, "llms.txt"), "utf8")).toContain("# Polyph API Digest");
    expect(mergeAgentsFile(agents)).toBe(agents);
  });

  it.each([
    ["negotiates a version", "initialize", { protocolVersion: "2025-03-26" }, { result: { protocolVersion: "2025-03-26" } }],
    ["offers its own version", "initialize", { protocolVersion: "1999-01-01" }, { result: { protocolVersion: "2025-06-18" } }],
    ["lists tools", "tools/list", {}, { result: { tools: [{ name: "echo" }] } }],
    ["calls a tool", "tools/call", { name: "echo", arguments: { text: "hi" } }, { result: { content: [{ type: "text", text: "hi" }] } }],
    ["reports a tool failure", "tools/call", { name: "echo" }, { result: { isError: true, content: [{ text: "text is required" }] } }],
    ["rejects an unknown tool", "tools/call", { name: "nope" }, { error: { code: -32602 } }],
    ["rejects an unknown method", "nope", {}, { error: { code: -32601 } }],
  ])("MCP server %s", async (_label, method, params, expected) => {
    const server = new McpServer("1.0.0", [ECHO_TOOL]);

    const response = await server.handle(JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }));

    expect(response).toMatchObject({ jsonrpc: "2.0", id: 1, ...expected });
  });

  it("MCP server stays silent for notifications and answers invalid JSON", async () => {
    const server = new McpServer("1.0.0", []);

    const responses = [
      await server.handle('{"jsonrpc":"2.0","method":"notifications/initialized"}'),
      await server.handle("{"),
    ];

    expect(responses).toMatchObject([undefined, { id: null, error: { code: -32700 } }]);
  });

  const ECHO_TOOL: McpTool = {
    name: "echo",
    description: "Returns its text",
    inputSchema: { type: "object" },
    async run({ text }) {
      if (typeof text !== "string") throw new Error("text is required");
      return text;
    },
  };

  async function createApp(files: Record<string, string>): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "polyph-agent-"));
    tempDirs.push(dir);
    for (const [name, content] of Object.entries(files)) {
      await fs.writeFile(path.join(dir, name), content);
    }
    return dir;
  }

  function createRuntime(cwd: string): {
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
        cwd: () => cwd,
        stdout: (message) => stdout.push(message),
        stderr: (message) => stderr.push(message),
      },
    };
  }
});
