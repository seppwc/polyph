import { describe, expect, expectTypeOf, it } from "vitest";
import { t } from "../index";

describe("event builder", () => {
  it("infers callback types for t.event() with and without payload", () => {
    const noPayload = t.event();
    const withPayload = t.event(t.int());

    expectTypeOf<t.infer<typeof noPayload>>().toEqualTypeOf<() => void>();
    expectTypeOf<t.infer<typeof withPayload>>().toEqualTypeOf<
      (payload: number) => void
    >();
  });

  it("parses function values for t.event()", () => {
    const noPayload = t.event();
    const withPayload = t.event(t.int());
    const fn = () => {};

    expect(noPayload.parse(fn)).toBe(fn);
    expect(withPayload.parse(fn)).toBe(fn);
  });

  it("rejects non-function values for t.event()", () => {
    const schema = t.event();

    const res = schema.safeParse("not-fn");

    expect(res).toEqual({
      success: false,
      issues: [{ message: "Expected event handler function" }],
    });
  });
});

describe("declarative metadata AST", () => {
  it("exposes static AST nodes for compiler inspection", () => {
    const ComponentProps = t.object({
      initialCount: t.default(t.int(), 0),
      label: t.optional(t.string()),
      tags: t.array(t.union(t.string(), t.number())),
      createdAt: t.date(),
      active: t.boolean(),
      onChanged: t.event(t.int()),
      onClose: t.event(),
    });

    expect(ComponentProps.ast).toEqual({
      kind: "object",
      shape: {
        initialCount: {
          kind: "default",
          inner: { kind: "int" },
          defaultValue: 0,
        },
        label: {
          kind: "optional",
          inner: { kind: "string" },
        },
        tags: {
          kind: "array",
          element: {
            kind: "union",
            options: [{ kind: "string" }, { kind: "number" }],
          },
        },
        createdAt: { kind: "date" },
        active: { kind: "boolean" },
        onChanged: {
          kind: "event",
          payload: { kind: "int" },
        },
        onClose: {
          kind: "event",
          payload: null,
        },
      },
    });
  });
});
