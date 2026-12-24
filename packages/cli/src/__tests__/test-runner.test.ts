import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli, type CliRuntime, type PolyphTestReport } from "../index";

describe("@polyph/cli polyph test", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  async function createTempFixture(
    files: Record<string, string>,
  ): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "polyph-cli-test-"));
    tempDirs.push(dir);
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      await fs.mkdir(path.dirname(full), { recursive: true });
      await fs.writeFile(full, content, "utf8");
    }
    return dir;
  }

  function createMemoryCliRuntime(cwd: string): {
    runtime: CliRuntime;
    stdout: string[];
    stderr: string[];
  } {
    const stdout: string[] = [];
    const stderr: string[] = [];
    return {
      runtime: {
        cwd: () => cwd,
        stdout: (m) => stdout.push(m),
        stderr: (m) => stderr.push(m),
      },
      stdout,
      stderr,
    };
  }

  it("executes component examples with endpoint-keyed mocks and closed expect vocabulary", async () => {
    const dir = await createTempFixture({
      "TodoPanel.polyph.tsx": `
import { component, Each, query, t } from "polyph";

const Todo = t.object({ id: t.string(), title: t.string() });

export const listTodos = query.read({
  args: t.object({}),
  returns: t.array(Todo),
  run: async () => [],
});

export const TodoPanel = component("TodoPanel", {
  props: {
    onSaved: t.event(t.object({ count: t.int() })),
  },
  events: { inc: null },
  initial: "idle",
  ctx: { count: 0 },
  states: {
    idle: {
      on: {
        inc: { to: "active", assign: (ctx) => ({ count: ctx.count + 1 }) },
      },
    },
    active: {
      on: {
        inc: { assign: (ctx) => ({ count: ctx.count + 1 }) },
      },
    },
  },
  view: ({ ctx, send, emit }) => {
    const todos = query(listTodos, {});
    return (
      <main>
        <h1>Todos</h1>
        <button onClick={() => send("inc")}>Increment</button>
        <button onClick={() => emit("onSaved", { count: ctx.count })}>Save</button>
        {todos.match({
          loading: () => <p>Loading</p>,
          error: (err) => <p role="alert">{err.message}</p>,
          ready: (items) => (
            <ul>
              <Each items={items} key={(i) => i.id}>
                {(item) => <li>{item.title}</li>}
              </Each>
            </ul>
          ),
        })}
      </main>
    );
  },
  examples: [
    {
      name: "loads todos, increments, and emits onSaved",
      mocks: new Map([[listTodos, [{ id: "1", title: "Write CLI" }]]]),
      steps: [
        { send: "inc" },
        { click: { role: "button", name: "Save" } },
      ],
      expect: {
        state: "active",
        ctx: { count: 1 },
        emitted: [{ event: "onSaved", payload: { count: 1 } }],
        a11y: [
          { role: "heading", name: "Todos", level: 1 },
          { role: "listitem", name: "Write CLI" },
        ],
      },
    },
    {
      name: "renders error alert when listTodos fails",
      mocks: new Map([
        [
          listTodos,
          () => {
            throw new Error("Network down");
          },
        ],
      ]),
      expect: {
        state: "idle",
        a11y: [{ role: "alert", exists: true }],
      },
    },
  ],
});
`,
    });

    const { runtime, stdout, stderr } = createMemoryCliRuntime(dir);
    const code = await runCli(["test", dir, "--json"], runtime);
    expect(stderr).toEqual([]);
    expect(code).toBe(0);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    expect(report.status).toBe("pass");
    expect(report.summary.passed).toBe(2);
    expect(report.summary.failed).toBe(0);
  });

  it("outputs failing expectation and event log up to failure in --json", async () => {
    const dir = await createTempFixture({
      "Counter.polyph.tsx": `
import { component } from "polyph";

export const Counter = component("Counter", {
  events: { inc: null },
  initial: "idle",
  ctx: { count: 0 },
  states: {
    idle: {
      on: {
        inc: { assign: (ctx) => ({ count: ctx.count + 1 }) },
      },
    },
  },
  view: ({ ctx, send }) => (
    <button onClick={() => send("inc")}>{ctx.count}</button>
  ),
  examples: [
    {
      name: "fails ctx expectation",
      steps: [{ send: "inc" }, { send: "inc" }],
      expect: {
        state: "idle",
        ctx: { count: 99 },
      },
    },
  ],
});
`,
    });

    const { runtime, stdout } = createMemoryCliRuntime(dir);
    const code = await runCli(["test", dir, "--json"], runtime);
    expect(code).toBe(1);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    expect(report.status).toBe("fail");
    expect(report.summary.failed).toBe(1);
    const fail = report.results[0]!;
    expect(fail.failingExpectation?.kind).toBe("ctx");
    expect(fail.failingExpectation?.expected).toEqual({ count: 99 });
    expect(fail.failingExpectation?.actual).toEqual({ count: 2 });
    expect(fail.eventLog).toBeDefined();
    expect(
      fail.eventLog!.filter((e) => e.type === "transition").length,
    ).toBe(2);
  });

  it("validates endpoint mocks against returns schema", async () => {
    const dir = await createTempFixture({
      "BadMock.polyph.tsx": `
import { component, query, t } from "polyph";

export const getItem = query.read({
  args: t.object({}),
  returns: t.object({ id: t.string(), count: t.int() }),
  run: async () => ({ id: "1", count: 1 }),
});

export const BadMock = component("BadMock", {
  view: () => {
    const res = query(getItem, {});
    return res.match({
      loading: () => <p>Loading</p>,
      error: () => <p>Error</p>,
      ready: (d) => <p>{d.id}</p>,
    });
  },
  examples: [
    {
      name: "invalid mock data",
      mocks: new Map([[getItem, { id: "1", count: "not-an-int" as any }]]),
      expect: { state: null },
    },
    {
      name: "error mock",
      mocks: new Map([[getItem, () => { throw new Error("fail"); }]]),
      expect: { state: null },
    },
  ],
});
`,
    });

    const { runtime, stdout } = createMemoryCliRuntime(dir);
    const code = await runCli(["test", dir, "--json"], runtime);
    expect(code).toBe(1);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    const first = report.results.find((r) => r.name === "invalid mock data")!;
    expect(first.status).toBe("fail");
    expect(first.failingExpectation?.kind).toBe("schema");
    expect(first.failingExpectation?.code).toBe("SCHEMA_MISMATCH");
  });

  it("rejects string keys in mocks with POLYPH550", async () => {
    const dir = await createTempFixture({
      "StringMock.polyph.tsx": `
import { component } from "polyph";

export const StringMock = component("StringMock", {
  view: () => <div>Hi</div>,
  examples: [
    {
      name: "string mock",
      mocks: new Map([["/api/todos", []]]) as any,
      expect: { state: null },
    },
  ],
});
`,
    });

    const { runtime, stdout } = createMemoryCliRuntime(dir);
    const code = await runCli(["test", dir, "--json"], runtime);
    expect(code).toBe(1);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    expect(report.results[0]!.failingExpectation?.code).toBe("POLYPH550");
  });

  it("rejects unknown keys in closed expect vocabulary", async () => {
    const dir = await createTempFixture({
      "BadExpect.polyph.tsx": `
import { component } from "polyph";

export const BadExpect = component("BadExpect", {
  view: () => <div>Hi</div>,
  examples: [
    {
      name: "unknown expect key",
      expect: { domHtml: "<div>Hi</div>" } as any,
    },
  ],
});
`,
    });

    const { runtime, stdout } = createMemoryCliRuntime(dir);
    const code = await runCli(["test", dir, "--json"], runtime);
    expect(code).toBe(1);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    expect(report.results[0]!.failingExpectation?.kind).toBe("expect-vocabulary");
  });

  it("fuzzes state-machine events against contract.never and shrinks to minimal counterexample", async () => {
    const dir = await createTempFixture({
      "ContractBug.polyph.tsx": `
import { component } from "polyph";

export const ContractBug = component("ContractBug", {
  events: { unlock: null, boom: null, noop: null },
  initial: "locked",
  ctx: { count: 0 },
  states: {
    locked: {
      on: {
        unlock: { to: "unlocked" },
        noop: { assign: (ctx) => ({ count: ctx.count }) },
      },
    },
    unlocked: {
      on: {
        boom: { assign: () => ({ count: -1 }) },
        noop: { assign: (ctx) => ({ count: ctx.count }) },
      },
    },
  },
  contract: {
    never: [(snap) => Number(snap.ctx.count) < 0],
  },
  view: ({ ctx }) => <div>{ctx.count}</div>,
});
`,
    });

    const { runtime, stdout } = createMemoryCliRuntime(dir);
    const code = await runCli(
      ["test", dir, "--json", "--seed", "42", "--fuzz-runs", "40"],
      runtime,
    );
    expect(code).toBe(1);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    const contractRes = report.results.find((r) => r.kind === "contract")!;
    expect(contractRes.status).toBe("fail");
    expect(contractRes.failingExpectation?.counterexample).toEqual([
      { event: "unlock" },
      { event: "boom" },
    ]);
    expect(contractRes.eventLog).toBeDefined();
    expect(contractRes.eventLog!.length).toBeGreaterThanOrEqual(2);
  });

  it("enforces POLYPH540 query-status coverage in polyph test", async () => {
    const dir = await createTempFixture({
      "MissingErrorCoverage.polyph.tsx": `
import { component, query, t } from "polyph";

export const fetchItems = query.read({
  args: t.object({}),
  returns: t.array(t.string()),
  run: async () => ["a"],
});

export const MissingErrorCoverage = component("MissingErrorCoverage", {
  view: () => {
    const items = query(fetchItems, {});
    return items.match({
      loading: () => <p>Loading</p>,
      error: (e) => <p>{e.message}</p>,
      ready: (d) => <p>{d.join(",")}</p>,
    });
  },
  examples: [
    {
      name: "only ready",
      mocks: new Map([[fetchItems, ["a"]]]),
      expect: { state: null },
    },
  ],
});
`,
    });

    const { runtime, stdout } = createMemoryCliRuntime(dir);
    const code = await runCli(["test", dir, "--json"], runtime);
    expect(code).toBe(1);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    const cov = report.results.find((r) => r.kind === "coverage")!;
    expect(cov.status).toBe("fail");
    expect(cov.failingExpectation?.code).toBe("POLYPH540");
  });

  it("flushes async invoke transitions triggered by example steps", async () => {
    const dir = await createTempFixture({
      "AsyncInvoke.polyph.tsx": `
import { component, query, t } from "polyph";

export const saveItem = query.write({
  args: t.object({ title: t.string() }),
  returns: t.object({ ok: t.boolean() }),
  run: async () => ({ ok: true }),
});

export const AsyncInvoke = component("AsyncInvoke", {
  events: { save: null },
  initial: "idle",
  ctx: { saved: false },
  states: {
    idle: {
      on: {
        save: { to: "saving" },
      },
    },
    saving: {
      invoke: {
        run: saveItem.from(() => ({ title: "test" })),
        onDone: {
          to: "done",
          assign: () => ({ saved: true }),
        },
        onError: {
          to: "idle",
        },
      },
    },
    done: {},
  },
  view: ({ send }) => <button onClick={() => send("save")}>Save</button>,
  examples: [
    {
      name: "completes async invoke after click step",
      mocks: new Map([[saveItem, { ok: true }]]),
      steps: [{ click: { role: "button", name: "Save" } }],
      expect: {
        state: "done",
        ctx: { saved: true },
      },
    },
  ],
});
`,
    });

    const { runtime, stdout } = createMemoryCliRuntime(dir);
    const code = await runCli(["test", dir, "--json"], runtime);
    expect(code).toBe(0);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    expect(report.status).toBe("pass");
    expect(report.summary.passed).toBe(1);
  });
});
