import { describe, expect, it } from "vitest";
import { SchemaError, t } from "../index";

describe("primitives", () => {
  it("parses strings and returns safeParse success for t.string()", () => {
    const schema = t.string();

    const parsed = schema.parse("hello");
    const safe = schema.safeParse("hello");

    expect(parsed).toBe("hello");
    expect(safe).toEqual({ success: true, data: "hello" });
  });

  it.each([123, null, undefined, true])(
    "rejects non-string %p for t.string()",
    (input) => {
      const schema = t.string();

      const res = schema.safeParse(input);

      expect(res).toEqual({
        success: false,
        issues: [{ message: "Expected string" }],
      });
    },
  );

  it("throws SchemaError when t.string().parse() receives a non-string", () => {
    const schema = t.string();

    expect(() => schema.parse(null)).toThrow(SchemaError);
  });

  it("parses finite numbers for t.number()", () => {
    const schema = t.number();

    expect(schema.parse(42.5)).toBe(42.5);
    expect(schema.parse(0)).toBe(0);
  });

  it.each([
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    "42",
  ])("rejects %p for t.number()", (input) => {
    const schema = t.number();

    const res = schema.safeParse(input);

    expect(res).toEqual({
      success: false,
      issues: [{ message: "Expected finite number" }],
    });
  });

  it("parses integers for t.int()", () => {
    const schema = t.int();

    expect(schema.parse(7)).toBe(7);
    expect(schema.parse(-3)).toBe(-3);
  });

  it.each([3.14, Number.NaN, Number.POSITIVE_INFINITY, "7"])(
    "rejects %p for t.int()",
    (input) => {
      const schema = t.int();

      const res = schema.safeParse(input);

      expect(res).toEqual({
        success: false,
        issues: [{ message: "Expected integer" }],
      });
    },
  );

  it("parses booleans for t.boolean()", () => {
    const schema = t.boolean();

    expect(schema.parse(true)).toBe(true);
    expect(schema.parse(false)).toBe(false);
  });

  it.each([1, 0, "true", null])("rejects %p for t.boolean()", (input) => {
    const schema = t.boolean();

    const res = schema.safeParse(input);

    expect(res).toEqual({
      success: false,
      issues: [{ message: "Expected boolean" }],
    });
  });

  it("parses valid Date instances for t.date()", () => {
    const schema = t.date();
    const now = new Date("2026-01-01T00:00:00.000Z");

    const parsed = schema.parse(now);

    expect(parsed).toBe(now);
  });

  it.each([new Date("invalid"), "2026-01-01", 0, null])(
    "rejects %p for t.date()",
    (input) => {
      const schema = t.date();

      const res = schema.safeParse(input);

      expect(res).toEqual({
        success: false,
        issues: [{ message: "Expected valid Date" }],
      });
    },
  );
});
