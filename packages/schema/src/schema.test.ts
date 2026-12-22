import { describe, expect, expectTypeOf, it } from "vitest";
import {
  adaptStandardSchema,
  coerceStringRecord,
  formatIssues,
  isStandardSchema,
  SchemaError,
  t,
  type StandardSchemaV1,
} from "./index";

describe("t schema builder", () => {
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

  describe("formatIssues and SchemaError", () => {
    it("returns 'Validation failed' when formatIssues receives an empty list", () => {
      const formatted = formatIssues([]);

      expect(formatted).toBe("Validation failed");
    });

    it("joins multiple formatted issues with '; '", () => {
      const formatted = formatIssues([
        { message: "Required", path: ["name"] },
        { message: "Too small" },
      ]);

      expect(formatted).toBe("name: Required; Too small");
    });

    it("formats PathSegment objects and numeric indices in issue paths", () => {
      const formatted = formatIssues([
        {
          message: "Invalid email",
          path: [{ key: "users" }, { key: 0 }, "email"],
        },
      ]);

      expect(formatted).toBe("users.[0].email: Invalid email");
    });

    it("sets name, issues, and formatted message on SchemaError", () => {
      const issues = [{ message: "Expected string", path: ["title"] }];

      const error = new SchemaError(issues);

      expect(error.name).toBe("SchemaError");
      expect(error.issues).toEqual(issues);
      expect(error.message).toBe("title: Expected string");
    });

    it("uses custom message when provided to SchemaError", () => {
      const issues = [{ message: "Expected string" }];

      const error = new SchemaError(issues, "Custom validation failure");

      expect(error.message).toBe("Custom validation failure");
      expect(error.issues).toEqual(issues);
    });
  });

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

    function createAsyncMinLengthValidator(): StandardSchemaV1<
      string,
      string
    > {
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
  });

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
});
