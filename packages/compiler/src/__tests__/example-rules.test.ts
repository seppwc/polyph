import { describe, expect, it } from "vitest";
import { checkCode } from "../core/compile";

describe("POLYPH550 & POLYPH540 example and coverage diagnostics", () => {
  it("emits POLYPH550 when example mocks use an object literal or string key", () => {
    const code = `
import { component } from "polyph";

export const Comp = component("Comp", {
  view: () => <div>Hello</div>,
  examples: [
    {
      name: "obj",
      mocks: { "/api/todos": [] },
      expect: { state: null },
    },
    {
      name: "str-map",
      mocks: new Map([["/api/todos", []]]),
      expect: { state: null },
    },
  ],
});
`;
    const res = checkCode(code, "/virtual/Comp.polyph.tsx");
    expect(res.diagnostics.map((d) => d.code)).toEqual(["POLYPH550", "POLYPH550"]);
  });

  it("enforces POLYPH540 only when strict: true (not in normal dev checks)", () => {
    const code = `
import { component, query, t } from "polyph";

export const listTodos = query.read({
  args: t.object({}),
  returns: t.array(t.string()),
  run: async () => [],
});

export const Comp = component("Comp", {
  queries: { todos: listTodos.from(() => ({})) },
  view: ({ queries }) => {
    return queries.todos.match({
      loading: () => <p>Loading</p>,
      error: (e) => <p>{e.message}</p>,
      ready: (d) => <p>{d.length}</p>,
    });
  },
  examples: [
    {
      name: "ready only",
      mocks: new Map([[listTodos, ["a"]]]),
      expect: { state: null },
    },
  ],
});
`;
    const devRes = checkCode(code, "/virtual/Comp.polyph.tsx");
    expect(devRes.diagnostics).toEqual([]);

    const strictRes = checkCode(code, "/virtual/Comp.polyph.tsx", {
      strict: true,
    });
    expect(strictRes.diagnostics).toHaveLength(1);
    expect(strictRes.diagnostics[0]!.code).toBe("POLYPH540");
    expect(strictRes.diagnostics[0]!.severity).toBe("error");
  });

  it("keeps the deprecated query() call a warning in strict mode", () => {
    const code = `
import { component, query, t } from "polyph";
const getName = query.read({ returns: t.string(), run: async () => "Ada" });
export const Name = component("Name", {
  view: () => <p>{query(getName).status}</p>,
  examples: [
    { mocks: new Map([[getName, "Ada"]]), expect: { state: null } },
    { mocks: new Map([[getName, () => { throw new Error("Offline"); }]]), expect: { state: null } },
  ],
});
`;

    const { diagnostics } = checkCode(code, "/virtual/Name.polyph.tsx", { strict: true });

    expect(diagnostics.map(({ code, severity }) => [code, severity])).toEqual([
      ["POLYPH520", "warning"],
    ]);
  });
});
