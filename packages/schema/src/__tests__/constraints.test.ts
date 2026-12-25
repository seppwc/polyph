import { describe, expect, expectTypeOf, it } from "vitest";
import { t } from "../index";

describe("constraints and value sets", () => {
  it.each([
    ["a short string", t.string({ min: 2 }), "a", "Must be at least 2 characters"],
    ["an empty required string", t.string({ min: 1 }), "", "Required"],
    ["a long string", t.string({ max: 1 }), "ab", "Must be at most 1 character"],
    ["a string off pattern", t.string({ pattern: /^\d+$/ }), "a1", "Invalid format"],
    ["a custom message", t.string({ min: 1, message: "Name it" }), "", "Name it"],
    ["a malformed email", t.email(), "ada@", "Enter a valid email address"],
    ["a small number", t.number({ min: 0.5 }), 0.4, "Must be at least 0.5"],
    ["a large int", t.int({ max: 3 }), 4, "Must be at most 3"],
    ["too few items", t.array(t.int(), { min: 1 }), [], "Must have at least 1 item"],
    ["too many items", t.array(t.int(), { max: 1 }), [1, 2], "Must have at most 1 item"],
    ["a value outside an enum", t.enum(["low", "high"]), "mid", "Expected one of: low, high"],
    ["another literal", t.literal("circle"), "square", 'Expected "circle"'],
    ["null where not nullable", t.nullable(t.string()), undefined, "Expected string"],
    ["a list for a record", t.record(t.int()), [1], "Expected object"],
  ])("rejects %s", (_, schema, value, message) => {
    expect(schema.safeParse(value)).toEqual({
      success: false,
      issues: [{ message }],
    });
  });

  it.each([
    ["string bounds", t.string({ min: 2, max: 2 }), "ab"],
    ["a global pattern twice", t.string({ pattern: /a/g }), "a"],
    ["an email", t.email(), "ada@example.com"],
    ["number bounds", t.number({ min: 1, max: 1 }), 1],
    ["array bounds", t.array(t.int(), { min: 1, max: 1 }), [1]],
    ["an enum value", t.enum(["low", "high"]), "high"],
    ["a literal", t.literal(false), false],
    ["null", t.nullable(t.string()), null],
    ["a record", t.record(t.int()), { apples: 2 }],
  ])("accepts %s", (_, schema, value) => {
    schema.parse(value);

    expect(schema.parse(value)).toEqual(value);
  });

  it("reports the key of a bad record value", () => {
    const counts = t.record(t.object({ total: t.int() }));

    expect(counts.safeParse({ apples: { total: "2" } })).toEqual({
      success: false,
      issues: [{ message: "Expected integer", path: ["apples", "total"] }],
    });
  });

  it("describes constraints in the ast", () => {
    const schema = t.object({
      slug: t.string({ min: 1, pattern: /^[a-z]+$/ }),
      contact: t.nullable(t.email()),
    });

    expect(schema.ast.shape).toEqual({
      slug: { kind: "string", min: 1, pattern: "^[a-z]+$" },
      contact: { kind: "nullable", inner: { kind: "string", format: "email" } },
    });
  });

  it("infers literal types that tell union members apart", () => {
    const Shape = t.union(
      t.object({ type: t.literal("circle"), radius: t.number() }),
      t.object({ type: t.literal("label"), size: t.enum(["s", "l"]) }),
    );

    expectTypeOf<t.infer<typeof Shape>>().toEqualTypeOf<
      { type: "circle"; radius: number } | { type: "label"; size: "s" | "l" }
    >();
    expect(Shape.parse({ type: "label", size: "l" })).toEqual({ type: "label", size: "l" });
  });
});
