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
  queries: { todos: listTodos.from(() => ({})) },
  view: ({ ctx, send, emit, queries }) => {
    return (
      <main>
        <h1>Todos</h1>
        <button onClick={() => send("inc")}>Increment</button>
        <button onClick={() => emit("onSaved", { count: ctx.count })}>Save</button>
        {queries.todos.match({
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
  queries: { res: getItem.from(() => ({})) },
  view: ({ queries }) => {
    return queries.res.match({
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
  queries: { items: fetchItems.from(() => ({})) },
  view: ({ queries }) => {
    return queries.items.match({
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

  it("clicks the button rather than a wrapper with the same text", async () => {
    const dir = await createTempFixture({
      "Saver.polyph.tsx": `
import { component } from "polyph";

export const Saver = component("Saver", {
  events: { save: null },
  initial: "editing",
  states: {
    editing: { on: { save: { to: "saved" } } },
    saved: {},
  },
  view: ({ send }) => (
    <main>
      <div>
        <button onClick={() => send("save")}>Save</button>
      </div>
    </main>
  ),
  examples: [
    { name: "saves", steps: [{ click: "Save" }], expect: { state: "saved" } },
  ],
});
`,
    });
    const { runtime, stdout } = createMemoryCliRuntime(dir);

    await runCli(["test", dir, "--json"], runtime);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    expect(report.results).toMatchObject([{ name: "saves", status: "pass" }]);
  });

  it.each(["input", "textarea"])("types into an <%s> field", async (tag) => {
    const dir = await createTempFixture({
      "Note.polyph.tsx": `
import { component, t } from "polyph";

export const Note = component("Note", {
  events: { write: t.string() },
  initial: "editing",
  ctx: { text: "" },
  states: {
    editing: {
      on: { write: { assign: (_ctx, env) => ({ text: env.event }) } },
    },
  },
  view: ({ send }) => (
    <${tag}
      aria-label="Note"
      onInput={(event) => send("write", event.currentTarget.value)}
    />
  ),
  examples: [
    {
      name: "writes",
      steps: [{ input: "Note", value: "Buy milk" }],
      expect: { ctx: { text: "Buy milk" } },
    },
  ],
});
`,
    });
    const { runtime, stdout } = createMemoryCliRuntime(dir);

    await runCli(["test", dir, "--json"], runtime);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    expect(report.results).toMatchObject([{ name: "writes", status: "pass" }]);
  });

  it("reports a file that fails to load and still tests the others", async () => {
    const dir = await createTempFixture({
      "Broken.polyph.tsx": `
import { component } from "polyph";

const settings = JSON.parse("not json");

export const Broken = component("Broken", {
  view: () => <p>{settings.title}</p>,
});
`,
      "Working.polyph.tsx": `
import { component } from "polyph";

export const Working = component("Working", {
  view: () => <h1>Hi</h1>,
  examples: [
    { name: "greets", expect: { a11y: [{ role: "heading", name: "Hi" }] } },
  ],
});
`,
    });
    const { runtime, stdout } = createMemoryCliRuntime(dir);

    const exitCode = await runCli(["test", dir, "--json"], runtime);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    expect(exitCode).toBe(1);
    expect(report.results).toMatchObject([
      { name: "module load", status: "fail" },
      { name: "greets", status: "pass" },
    ]);
  });

  it("invalidates reads after a mocked write", async () => {
    const dir = await createTempFixture({
      "Items.polyph.tsx": `
import { component, Each, query, t } from "polyph";

export const listItems = query.read({
  args: t.object({}),
  returns: t.array(t.string()),
  run: async () => [],
});

export const addItem = query.write({
  args: t.object({ title: t.string() }),
  returns: t.object({ ok: t.boolean() }),
  invalidates: [listItems],
  run: async () => ({ ok: false }),
});

const savedItems = ["First"];

export const Items = component("Items", {
  events: { add: null },
  initial: "idle",
  states: {
    idle: { on: { add: { to: "adding" } } },
    adding: {
      invoke: {
        run: addItem.from(() => ({ title: "Second" })),
        onDone: { to: "added" },
        onError: { to: "idle" },
      },
    },
    added: {},
  },
  queries: { items: listItems.from(() => ({})) },
  view: ({ send, queries }) => {
    return (
      <main>
        <button onClick={() => send("add")}>Add</button>
        {queries.items.match({
          loading: () => <p>Loading</p>,
          error: (err) => <p role="alert">{err.message}</p>,
          ready: (titles) => (
            <ul>
              <Each items={titles} key={(title) => title}>
                {(title) => <li>{title}</li>}
              </Each>
            </ul>
          ),
        })}
      </main>
    );
  },
  examples: [
    {
      name: "shows the added item",
      mocks: new Map<any, any>([
        [listItems, () => [...savedItems]],
        [addItem, ({ title }: { title: string }) => {
          savedItems.push(title);
          return { ok: true };
        }],
      ]),
      steps: [{ click: { role: "button", name: "Add" } }],
      expect: {
        state: "added",
        a11y: [{ role: "listitem", name: "Second" }],
      },
    },
  ],
});
`,
    });
    const { runtime, stdout } = createMemoryCliRuntime(dir);

    await runCli(["test", dir, "--json"], runtime);

    const report = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    const example = report.results.find(
      ({ name }) => name === "shows the added item",
    );
    expect(example).toMatchObject({ status: "pass" });
  });

  it("mocks endpoints with mock, mock.error and mock.pending", async () => {
    const dir = await createTempFixture({
      "Todos.polyph.tsx": `
import { component, mock, query, t } from "polyph";
const listTodos = query.read({ returns: t.array(t.string()), run: async () => ["real"] });
export const Todos = component("Todos", {
  queries: { todos: listTodos },
  view: ({ queries }) =>
    queries.todos.match({
      loading: () => <p role="status" aria-label="Loading">Loading</p>,
      error: (error) => <p role="alert" aria-label={error.message}>{error.message}</p>,
      ready: (todos) => <h1>{todos.join()}</h1>,
    }),
  examples: [
    { name: "ready", mocks: [mock(listTodos, ["Buy milk"])], expect: { a11y: [{ role: "heading", name: "Buy milk" }] } },
    { name: "error", mocks: [mock.error(listTodos, "Offline")], expect: { a11y: [{ role: "alert", name: "Offline" }] } },
    { name: "loading", mocks: [mock.pending(listTodos)], expect: { a11y: [{ role: "status", name: "Loading" }] } },
  ],
});
`,
    });
    const { runtime, stdout } = createMemoryCliRuntime(dir);

    await runCli(["test", dir, "--json"], runtime);

    const { results } = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    expect(results.map(({ name, status }) => [name, status])).toEqual([
      ["ready", "pass"],
      ["error", "pass"],
      ["loading", "pass"],
    ]);
  });

  it("fills in text fields, checkboxes and selects of a form", async () => {
    const dir = await createTempFixture({
      "Plan.polyph.tsx": `
import { component, t } from "polyph";
export const Plan = component("Plan", {
  initial: "editing",
  ctx: { saved: null as unknown },
  events: { save: t.object({ name: t.string(), plan: t.enum(["free", "pro"]), agree: t.boolean() }) },
  states: { editing: { on: { save: { to: "saved", assign: (_, { event }) => ({ saved: event }) } } }, saved: {} },
  form: { submit: "save", initial: { plan: "free" } },
  view: ({ form }) => (
    <form {...form.props}>
      <input aria-label="Name" {...form.field("name")} />
      <select aria-label="Plan" {...form.field("plan")}>
        <option value="free">Free</option>
        <option value="pro">Pro</option>
      </select>
      <input type="checkbox" aria-label="Agree" {...form.field("agree")} />
      <button>Save</button>
    </form>
  ),
  examples: [
    {
      name: "saves",
      steps: [
        { input: { name: "Name" }, value: "Ada" },
        { input: { role: "combobox", name: "Plan" }, value: "pro" },
        { click: { role: "checkbox", name: "Agree" } },
        { click: { role: "button", name: "Save" } },
      ],
      expect: { state: "saved", ctx: { saved: { name: "Ada", plan: "pro", agree: true } } },
    },
  ],
});
`,
    });
    const { runtime, stdout } = createMemoryCliRuntime(dir);

    await runCli(["test", dir, "--json"], runtime);

    const { results } = JSON.parse(stdout.join("\n")) as PolyphTestReport;
    expect(results).toMatchObject([{ name: "saves", status: "pass" }]);
  });
});
