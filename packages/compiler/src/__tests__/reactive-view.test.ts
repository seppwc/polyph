import * as polyphRuntime from "polyph";
import * as polyphDom from "polyph/dom";
import { afterEach, describe, expect, it } from "vitest";
import { compileCode } from "../core/compile";

describe("reactive view values", () => {
  let app: polyphRuntime.MountedApp | undefined;

  afterEach(() => {
    app?.unmount();
    app = undefined;
  });

  it("updates a destructured state", async () => {
    const container = await mountView(`({ state, send }) => (
      <main><button onClick={() => send("next")} /><p>{state}</p></main>
    )`);

    clickNext(container);

    expect(container.querySelector("p")?.textContent).toBe("open");
  });

  it.each([
    ["an identifier", "const count = ctx.count;", "count"],
    ["an expression", 'const count = "n" + ctx.count;', "count.slice(1)"],
    ["another const", "const base = ctx.count; const count = base * 1;", "count"],
    ["a destructured object", "const { count } = ctx;", "count"],
    ["a renamed key", "const { count: total } = ctx;", "total"],
    ["a default", "const { missing = ctx.count } = ctx;", "missing"],
    ["a nested key", "const { user: { visits } } = ctx;", "visits"],
    ["an array item", "const [first] = ctx.list;", "first"],
    ["a filtered list", "const kept = ctx.list.filter((n) => n === ctx.count);", "kept.length && ctx.count"],
    ["an object shorthand", "const { count } = ctx; const label = { count };", "label.count"],
  ])("updates a const read from %s", async (_, setup, read) => {
    const container = await mountView(`({ ctx, send }) => {
      ${setup}
      return <main><button onClick={() => send("next")} /><p>{${read}}</p></main>;
    }`);

    clickNext(container);

    expect(container.querySelector("p")?.textContent).toBe("1");
  });

  it("switches a returned conditional", async () => {
    const container = await mountView(`({ state, send }) =>
      state === "open" ? <p>opened</p> : <button onClick={() => send("next")} />`);

    clickNext(container);

    expect(container.innerHTML).toBe("<p>opened</p>");
  });

  it("switches between early returns", async () => {
    const container = await mountView(`({ ctx, state, send }) => {
      if (state === "idle") {
        return <button onClick={() => send("next")} />;
      }
      const label = "count " + ctx.count;
      if (ctx.count > 1) return <b>{label}</b>;
      return <button onClick={() => send("next")}>{label}</button>;
    }`);

    clickNext(container);
    const afterFirst = container.innerHTML;
    clickNext(container);

    expect(afterFirst).toBe("<button>count 1</button>");
    expect(container.innerHTML).toBe("<b>count 2</b>");
  });

  it("updates values destructured in an Each row", async () => {
    const container = await mountView(`({ ctx, send }) => (
      <main>
        <button onClick={() => send("next")} />
        <Each items={ctx.rows} key={(row) => row.id}>
          {({ id, visits }) => {
            const isCurrent = visits === ctx.count;
            return <p>{id}{visits}{isCurrent ? "current" : "stale"}</p>;
          }}
        </Each>
      </main>
    )`);

    clickNext(container);

    expect(container.querySelector("p")?.textContent).toBe("a1current");
  });

  it("reads the latest value in an event handler", async () => {
    const container = await mountView(`({ ctx, send }) => {
      const { count } = ctx;
      return (
        <main>
          <button onClick={() => send("next")} />
          <i onClick={(event) => { event.currentTarget.title = String(count); }} />
        </main>
      );
    }`);

    clickNext(container);
    container.querySelector("i")!.click();

    expect(container.querySelector("i")?.title).toBe("1");
  });

  async function mountView(view: string): Promise<HTMLElement> {
    const { code } = await compileCode(
      `import { component, Each } from "polyph";
export const Probe = component("Probe", {
  events: { next: null },
  initial: "idle",
  ctx: { count: 0, list: [0], user: { visits: 0 }, rows: [{ id: "a", visits: 0 }] },
  states: {
    idle: { on: { next: { to: "open", assign: advance } } },
    open: { on: { next: { assign: advance } } },
  },
  view: ${view},
});
function advance(ctx) {
  const count = ctx.count + 1;
  return { count, list: [count], user: { visits: count }, rows: [{ id: "a", visits: count }] };
}`,
      "/virtual/Probe.polyph.tsx",
      { sourceMap: false },
    );
    const Probe = evaluateExport(code, "Probe") as polyphRuntime.PolyphComponent;
    app = polyphRuntime.mount(() => Probe({}));
    return app.container as HTMLElement;
  }

  function evaluateExport(code: string, name: string): unknown {
    const body = code
      .replace(/import \{([^}]*)\} from "([^"]+)";/g, (_, names: string, from) =>
        `const {${names.replaceAll(" as ", ": ")}} = modules["${from}"];`,
      )
      .replace(/export const/g, "const");
    const run = new Function("modules", `${body}\nreturn ${name};`);
    return run({ polyph: polyphRuntime, "polyph/dom": polyphDom });
  }

  function clickNext(container: HTMLElement): void {
    container.querySelector("button")!.click();
    polyphRuntime.flushSync();
  }
});
