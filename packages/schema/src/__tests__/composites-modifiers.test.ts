import { describe, expect, expectTypeOf, it } from "vitest";
import { t } from "../index";

describe("modifiers: optional and default", () => {
  it("accepts undefined and inner values for t.optional()", () => {
    const schema = t.optional(t.int());

    expectTypeOf<t.infer<typeof schema>>().toEqualTypeOf<
      number | undefined
    >();
    expect(schema.parse(undefined)).toBeUndefined();
    expect(schema.parse(10)).toBe(10);
  });

  it("rejects invalid non-undefined values for t.optional()", () => {
    const schema = t.optional(t.int());

    const res = schema.safeParse("bad");

    expect(res).toEqual({
      success: false,
      issues: [{ message: "Expected integer" }],
    });
  });

  it("returns the default value when t.default() receives undefined", () => {
    const schema = t.default(t.boolean(), false);

    const parsed = schema.parse(undefined);

    expect(parsed).toBe(false);
  });

  it("parses provided values and infers input/output types for t.default()", () => {
    const schema = t.default(t.boolean(), false);

    expectTypeOf<t.infer<typeof schema>>().toEqualTypeOf<boolean>();
    expectTypeOf<t.input<typeof schema>>().toEqualTypeOf<
      boolean | undefined
    >();
    expect(schema.parse(true)).toBe(true);
  });

  it("rejects invalid non-undefined values for t.default()", () => {
    const schema = t.default(t.boolean(), false);

    const res = schema.safeParse("nope");

    expect(res).toEqual({
      success: false,
      issues: [{ message: "Expected boolean" }],
    });
  });
});

describe("composites: array, object, union", () => {
  it("parses valid arrays and empty arrays for t.array()", () => {
    const schema = t.array(t.int());

    expect(schema.parse([1, 2, 3])).toEqual([1, 2, 3]);
    expect(schema.parse([])).toEqual([]);
  });

  it("rejects non-array inputs for t.array()", () => {
    const schema = t.array(t.int());

    const res = schema.safeParse("not-array");

    expect(res).toEqual({
      success: false,
      issues: [{ message: "Expected array" }],
    });
  });

  it("reports element index paths for invalid t.array() items", () => {
    const schema = t.array(t.int());

    const res = schema.safeParse([1, "two", 3.5]);

    expect(res).toEqual({
      success: false,
      issues: [
        { message: "Expected integer", path: [1] },
        { message: "Expected integer", path: [2] },
      ],
    });
  });

  it("prepends nested array index paths for nested t.array() schemas", () => {
    const matrix = t.array(t.array(t.int()));

    const res = matrix.safeParse([[1], [2, "bad"]]);

    expect(res).toEqual({
      success: false,
      issues: [{ message: "Expected integer", path: [1, 1] }],
    });
  });

  it("infers input and output types for t.object() with optional and default fields", () => {
    const TodoSchema = t.object({
      id: t.string(),
      title: t.string(),
      done: t.default(t.boolean(), false),
      priority: t.optional(t.int()),
    });

    expectTypeOf<t.infer<typeof TodoSchema>>().toEqualTypeOf<{
      id: string;
      title: string;
      done: boolean;
      priority?: number | undefined;
    }>();
    expectTypeOf<t.input<typeof TodoSchema>>().toEqualTypeOf<{
      id: string;
      title: string;
      done?: boolean | undefined;
      priority?: number | undefined;
    }>();
  });

  it("applies default values for omitted fields in t.object()", () => {
    const TodoSchema = t.object({
      id: t.string(),
      title: t.string(),
      done: t.default(t.boolean(), false),
    });

    const parsed = TodoSchema.parse({ id: "1", title: "Write tests" });

    expect(parsed).toEqual({
      id: "1",
      title: "Write tests",
      done: false,
    });
  });

  it("strips unknown keys from t.object() output", () => {
    const TodoSchema = t.object({
      id: t.string(),
      title: t.string(),
    });

    const parsed = TodoSchema.parse({
      id: "2",
      title: "Ship",
      extra: "stripped",
    });

    expect(parsed).toEqual({ id: "2", title: "Ship" });
  });

  it("omits optional keys with explicit undefined from t.object() output", () => {
    const schema = t.object({
      id: t.string(),
      priority: t.optional(t.int()),
    });

    const parsed = schema.parse({ id: "1", priority: undefined });

    expect(parsed).toEqual({ id: "1" });
    expect("priority" in parsed).toBe(false);
  });

  it("accepts empty objects and strips extra keys for t.object({})", () => {
    const empty = t.object({});

    const parsed = empty.parse({ extra: 1 });

    expect(parsed).toEqual({});
  });

  it.each([null, [], "str", 123])(
    "rejects non-object %p for t.object()",
    (input) => {
      const schema = t.object({ id: t.string() });

      const res = schema.safeParse(input);

      expect(res).toEqual({
        success: false,
        issues: [{ message: "Expected object" }],
      });
    },
  );

  it("reports missing required keys with field path in t.object()", () => {
    const schema = t.object({ id: t.string(), title: t.string() });

    const res = schema.safeParse({ title: "Only title" });

    expect(res).toEqual({
      success: false,
      issues: [{ message: "Expected string", path: ["id"] }],
    });
  });

  it("collects all field issues in a single safeParse call for t.object()", () => {
    const schema = t.object({ id: t.string(), count: t.int() });

    const res = schema.safeParse({ id: 123, count: "bad" });

    expect(res).toEqual({
      success: false,
      issues: [
        { message: "Expected string", path: ["id"] },
        { message: "Expected integer", path: ["count"] },
      ],
    });
  });

  it("prepends object and array paths for nested t.object() errors", () => {
    const nested = t.object({
      items: t.array(t.object({ id: t.string(), title: t.string() })),
    });

    const res = nested.safeParse({
      items: [{ id: 123, title: "ok" }],
    });

    expect(res).toEqual({
      success: false,
      issues: [{ message: "Expected string", path: ["items", 0, "id"] }],
    });
  });

  it("parses values matching any member and infers union type for t.union()", () => {
    const schema = t.union(t.string(), t.int());

    expectTypeOf<t.infer<typeof schema>>().toEqualTypeOf<string | number>();
    expect(schema.parse("abc")).toBe("abc");
    expect(schema.parse(42)).toBe(42);
  });

  it.each([true, 1.5, null])(
    "rejects %p when no t.union() member matches",
    (input) => {
      const schema = t.union(t.string(), t.int());

      const res = schema.safeParse(input);

      expect(res).toEqual({
        success: false,
        issues: [{ message: "Value did not match any union member" }],
      });
    },
  );

  it("throws when t.union() is called with no schemas", () => {
    // @ts-expect-error testing runtime guard against empty union
    expect(() => t.union()).toThrow("t.union requires at least one schema");
  });
});
