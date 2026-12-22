import { describe, expect, expectTypeOf, it } from "vitest";
import {
  adaptStandardSchema,
  isStandardSchema,
  SchemaError,
  t,
  type StandardSchemaV1,
} from "../index";

function createSyncEmailValidator(): StandardSchemaV1<
  { email: string },
  { email: string }
> {
  return {
    "~standard": {
      version: 1,
      vendor: "zod",
      validate: (value) => {
        if (
          typeof value === "object" &&
          value !== null &&
          "email" in value &&
          typeof (value as { email: unknown }).email === "string" &&
          (value as { email: string }).email.includes("@")
        ) {
          return { value: { email: (value as { email: string }).email } };
        }
        return {
          issues: [{ message: "Invalid email", path: ["email"] }],
        };
      },
    },
  };
}

function createAsyncMinLengthValidator(): StandardSchemaV1<string, string> {
  return {
    "~standard": {
      version: 1,
      vendor: "async-custom",
      validate: async (value) => {
        if (typeof value === "string" && value.length >= 3) {
          return { value };
        }
        return { issues: [{ message: "Too short" }] };
      },
    },
  };
}

describe("Standard Schema v1 interop", () => {
  it("implements ~standard on all t schemas", () => {
    const User = t.object({ name: t.string(), age: t.int() });

    expect(isStandardSchema(User)).toBe(true);
    expect(User["~standard"].version).toBe(1);
    expect(User["~standard"].vendor).toBe("polyph");
    expect(User["~standard"].validate({ name: "Ada", age: 30 })).toEqual({
      value: { name: "Ada", age: 30 },
    });
    expect(
      User["~standard"].validate({ name: "Ada", age: "thirty" }),
    ).toEqual({
      issues: [{ message: "Expected integer", path: ["age"] }],
    });
  });

  it.each([
    null,
    undefined,
    "str",
    123,
    {},
    { "~standard": null },
    { "~standard": { version: 2, validate: () => ({ value: 1 }) } },
    { "~standard": { version: 1, validate: "not-a-fn" } },
  ])(
    "returns false from isStandardSchema for invalid candidate %p",
    (candidate) => {
      expect(isStandardSchema(candidate)).toBe(false);
    },
  );

  it("returns true from isStandardSchema for function-based Standard Schema objects", () => {
    const fnValidator = Object.assign(() => {}, {
      "~standard": {
        version: 1 as const,
        vendor: "external-fn",
        validate: (v: unknown) => ({ value: v }),
      },
    });

    expect(isStandardSchema(fnValidator)).toBe(true);
  });

  it("preserves external vendor ast and infers output type in adaptStandardSchema", () => {
    const adapted = adaptStandardSchema(createSyncEmailValidator());

    expectTypeOf<t.infer<typeof adapted>>().toEqualTypeOf<{
      email: string;
    }>();
    expect(adapted.ast).toEqual({ kind: "external", vendor: "zod" });
  });

  it("parses and safeParses valid values via adapted sync Standard Schema", () => {
    const adapted = adaptStandardSchema(createSyncEmailValidator());

    expect(adapted.parse({ email: "a@b.com" })).toEqual({
      email: "a@b.com",
    });
    expect(adapted.safeParse({ email: "a@b.com" })).toEqual({
      success: true,
      data: { email: "a@b.com" },
    });
  });

  it("returns issues and throws formatted SchemaError for invalid sync values", () => {
    const adapted = adaptStandardSchema(createSyncEmailValidator());

    expect(adapted.safeParse({ email: "bad" })).toEqual({
      success: false,
      issues: [{ message: "Invalid email", path: ["email"] }],
    });
    expect(() => adapted.parse({ email: "bad" })).toThrow(
      "email: Invalid email",
    );
  });

  it("awaits sync validators when called via parseAsync and safeParseAsync", async () => {
    const adapted = adaptStandardSchema(createSyncEmailValidator());

    await expect(adapted.parseAsync({ email: "a@b.com" })).resolves.toEqual({
      email: "a@b.com",
    });
    await expect(
      adapted.safeParseAsync({ email: "a@b.com" }),
    ).resolves.toEqual({
      success: true,
      data: { email: "a@b.com" },
    });
  });

  it("throws SchemaError when calling safeParse or parse on an async validator", () => {
    const adapted = adaptStandardSchema(createAsyncMinLengthValidator());

    expect(() => adapted.safeParse("abc")).toThrow(SchemaError);
    expect(() => adapted.parse("abc")).toThrow(
      'Validator "async-custom" is asynchronous; use parseAsync or safeParseAsync',
    );
  });

  it("resolves valid values via parseAsync and safeParseAsync on an async validator", async () => {
    const adapted = adaptStandardSchema(createAsyncMinLengthValidator());

    await expect(adapted.parseAsync("abc")).resolves.toBe("abc");
    await expect(adapted.safeParseAsync("abc")).resolves.toEqual({
      success: true,
      data: "abc",
    });
  });

  it("rejects and returns failure result for invalid values on an async validator", async () => {
    const adapted = adaptStandardSchema(createAsyncMinLengthValidator());

    await expect(adapted.safeParseAsync("ab")).resolves.toEqual({
      success: false,
      issues: [{ message: "Too short" }],
    });
    await expect(adapted.parseAsync("ab")).rejects.toThrow("Too short");
  });
});
