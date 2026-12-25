import { t, type AnyTSchema } from "polyph";
import { describe, expect, it } from "vitest";
import { createPrng } from "../domain/fuzzer";
import { generatePayloadFromSchema } from "../domain/payload-generator";

describe("generatePayloadFromSchema", () => {
  it.each<[string, AnyTSchema]>([
    ["string bounds", t.string({ min: 3, max: 4 })],
    ["an email", t.email()],
    ["number bounds", t.number({ min: 0.2, max: 0.3 })],
    ["an int with only max", t.int({ max: -5 })],
    ["an enum", t.enum(["low", "high"])],
    ["array bounds", t.array(t.literal("x"), { min: 4, max: 5 })],
    ["a nested record", t.record(t.nullable(t.int({ min: 5, max: 6 })))],
  ])("satisfies %s", (_, schema) => {
    const rand = createPrng(1);

    const results = Array.from({ length: 30 }, () =>
      generatePayloadFromSchema(schema, rand),
    );

    expect(
      results.every((result) => result.ok && schema.safeParse(result.payload).success),
    ).toBe(true);
  });

  it("gives up on a pattern it cannot satisfy", () => {
    const schema = t.string({ pattern: /^#[0-9a-f]{6}$/ });

    expect(generatePayloadFromSchema(schema, createPrng(1))).toEqual({ ok: false });
  });
});
