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
import { component, defineApi, query, t } from "polyph";

export const listTodos = defineApi.read({
  args: t.object({}),
  returns: t.array(t.string()),
  run: async () => [],
});

export const Comp = component("Comp", {
  view: () => {
    const q = query(listTodos, {});
    return q.match({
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
});
