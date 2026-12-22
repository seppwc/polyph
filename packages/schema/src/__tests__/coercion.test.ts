import { describe, expect, it } from "vitest";
import { coerceStringRecord, t, type StandardSchemaV1 } from "../index";

describe("coerceStringRecord", () => {
  it("coerces number, int, boolean, optional, and default fields from strings", () => {
    const schema = t.object({
      page: t.default(t.int(), 1),
      ratio: t.optional(t.number()),
      active: t.boolean(),
      q: t.string(),
    });

    const coerced = coerceStringRecord(schema, {
      page: "3",
      ratio: "1.5",
      active: "true",
      q: "hello",
    });

    expect(coerced).toEqual({
      page: 3,
      ratio: 1.5,
      active: true,
      q: "hello",
    });
  });

  it("coerces 'false' to false for t.boolean() fields", () => {
    const schema = t.object({ active: t.boolean() });

    const coerced = coerceStringRecord(schema, { active: "false" });

    expect(coerced).toEqual({ active: false });
  });

  it.each(["yes", "1", ""])(
    "leaves invalid boolean string %p unchanged in coerceStringRecord",
    (rawBool) => {
      const schema = t.object({ active: t.boolean() });

      const coerced = coerceStringRecord(schema, { active: rawBool });

      expect(coerced).toEqual({ active: rawBool });
    },
  );

  it.each(["", "   ", "abc"])(
    "leaves empty, whitespace, and non-numeric string %p unchanged for number and int",
    (rawNum) => {
      const schema = t.object({ count: t.int(), ratio: t.number() });

      const coerced = coerceStringRecord(schema, {
        count: rawNum,
        ratio: rawNum,
      });

      expect(coerced).toEqual({ count: rawNum, ratio: rawNum });
    },
  );

  it("preserves unknown keys as raw strings in coerceStringRecord", () => {
    const schema = t.object({ page: t.int() });

    const coerced = coerceStringRecord(schema, {
      page: "2",
      unknownKey: "42",
    });

    expect(coerced).toEqual({ page: 2, unknownKey: "42" });
  });

  it("forwards coerceRecord through t.optional() and t.default() object schemas", () => {
    const optionalObj = t.optional(t.object({ page: t.int() }));
    const defaultObj = t.default(t.object({ active: t.boolean() }), {
      active: false,
    });

    expect(coerceStringRecord(optionalObj, { page: "5" })).toEqual({
      page: 5,
    });
    expect(coerceStringRecord(defaultObj, { active: "true" })).toEqual({
      active: true,
    });
  });

  it("returns a shallow copy unchanged for non-object and external schemas", () => {
    const external: StandardSchemaV1<{ count: number }> = {
      "~standard": {
        version: 1,
        vendor: "custom",
        validate: (v) => ({ value: v as { count: number } }),
      },
    };

    expect(coerceStringRecord(t.string(), { count: "42" })).toEqual({
      count: "42",
    });
    expect(coerceStringRecord(external, { count: "42" })).toEqual({
      count: "42",
    });
  });
});
