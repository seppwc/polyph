import { describe, expect, expectTypeOf, it } from "vitest";
import {
  adaptStandardSchema,
  coerceStringRecord,
  isStandardSchema,
  SchemaError,
  t,
  type StandardSchemaV1,
} from "./index";

describe("t schema builder", () => {
  describe("primitives", () => {
    it("validates t.string()", () => {
      const schema = t.string();
      expect(schema.parse("hello")).toBe("hello");
      expect(schema.safeParse("hello")).toEqual({ success: true, data: "hello" });
      expect(schema.safeParse(123)).toEqual({
        success: false,
        issues: [{ message: "Expected string" }],
      });
      expect(() => schema.parse(null)).toThrow(SchemaError);
    });

    it("validates t.number()", () => {
      const schema = t.number();
      expect(schema.parse(42.5)).toBe(42.5);
      expect(schema.parse(0)).toBe(0);
      expect(schema.safeParse(Number.NaN).success).toBe(false);
      expect(schema.safeParse(Number.POSITIVE_INFINITY).success).toBe(false);
      expect(schema.safeParse("42").success).toBe(false);
    });

    it("validates t.int()", () => {
      const schema = t.int();
      expect(schema.parse(7)).toBe(7);
      expect(schema.parse(-3)).toBe(-3);
      expect(schema.safeParse(3.14).success).toBe(false);
      expect(schema.safeParse(Number.NaN).success).toBe(false);
      expect(schema.safeParse("7").success).toBe(false);
    });

    it("validates t.boolean()", () => {
      const schema = t.boolean();
      expect(schema.parse(true)).toBe(true);
      expect(schema.parse(false)).toBe(false);
      expect(schema.safeParse(1).success).toBe(false);
      expect(schema.safeParse("true").success).toBe(false);
    });

    it("validates t.date()", () => {
      const schema = t.date();
      const now = new Date("2026-01-01T00:00:00.000Z");
      expect(schema.parse(now)).toBe(now);
      expect(schema.safeParse(new Date("invalid")).success).toBe(false);
      expect(schema.safeParse("2026-01-01").success).toBe(false);
    });
  });

  describe("modifiers: optional and default", () => {
    it("validates t.optional()", () => {
      const schema = t.optional(t.int());
      expect(schema.parse(undefined)).toBeUndefined();
      expect(schema.parse(10)).toBe(10);
      expect(schema.safeParse("bad").success).toBe(false);

      expectTypeOf<t.infer<typeof schema>>().toEqualTypeOf<
        number | undefined
      >();
    });

    it("validates t.default()", () => {
      const schema = t.default(t.boolean(), false);
      expect(schema.parse(undefined)).toBe(false);
      expect(schema.parse(true)).toBe(true);
      expect(schema.safeParse("nope").success).toBe(false);

      expectTypeOf<t.infer<typeof schema>>().toEqualTypeOf<boolean>();
      expectTypeOf<t.input<typeof schema>>().toEqualTypeOf<
        boolean | undefined
      >();
    });
  });

  describe("composites: array, object, union", () => {
    it("validates t.array() with element paths", () => {
      const schema = t.array(t.int());
      expect(schema.parse([1, 2, 3])).toEqual([1, 2, 3]);
      expect(schema.safeParse("not-array").success).toBe(false);

      const res = schema.safeParse([1, "two", 3.5]);
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.issues).toEqual([
          { message: "Expected integer", path: [1] },
          { message: "Expected integer", path: [2] },
        ]);
      }
    });

    it("validates t.object() with defaults, optionals, nested paths, and type inference", () => {
      const TodoSchema = t.object({
        id: t.string(),
        title: t.string(),
        done: t.default(t.boolean(), false),
        priority: t.optional(t.int()),
      });

      type Todo = t.infer<typeof TodoSchema>;
      expectTypeOf<Todo>().toEqualTypeOf<{
        id: string;
        title: string;
        done: boolean;
        priority?: number | undefined;
      }>();

      type TodoInput = t.input<typeof TodoSchema>;
      expectTypeOf<TodoInput>().toEqualTypeOf<{
        id: string;
        title: string;
        done?: boolean | undefined;
        priority?: number | undefined;
      }>();

      expect(TodoSchema.parse({ id: "1", title: "Write tests" })).toEqual({
        id: "1",
        title: "Write tests",
        done: false,
      });

      expect(
        TodoSchema.parse({
          id: "2",
          title: "Ship",
          done: true,
          priority: 1,
          extra: "stripped",
        }),
      ).toEqual({
        id: "2",
        title: "Ship",
        done: true,
        priority: 1,
      });

      expect(TodoSchema.safeParse(null).success).toBe(false);
      expect(TodoSchema.safeParse([]).success).toBe(false);

      const nested = t.object({
        items: t.array(TodoSchema),
      });
      const err = nested.safeParse({
        items: [{ id: 123, title: "ok" }],
      });
      expect(err.success).toBe(false);
      if (!err.success) {
        expect(err.issues).toEqual([
          { message: "Expected string", path: ["items", 0, "id"] },
        ]);
      }
    });

    it("validates t.union()", () => {
      const schema = t.union(t.string(), t.int());
      expectTypeOf<t.infer<typeof schema>>().toEqualTypeOf<string | number>();

      expect(schema.parse("abc")).toBe("abc");
      expect(schema.parse(42)).toBe(42);
      expect(schema.safeParse(true).success).toBe(false);
      expect(schema.safeParse(1.5).success).toBe(false);
    });

    it("throws if t.union() is called with no schemas", () => {
      // @ts-expect-error testing runtime guard against empty union
      expect(() => t.union()).toThrow("t.union requires at least one schema");
    });
  });

  describe("event builder", () => {
    it("validates t.event() with and without payload", () => {
      const noPayload = t.event();
      const withPayload = t.event(t.int());

      expectTypeOf<t.infer<typeof noPayload>>().toEqualTypeOf<() => void>();
      expectTypeOf<t.infer<typeof withPayload>>().toEqualTypeOf<
        (payload: number) => void
      >();

      const fn = () => {};
      expect(noPayload.parse(fn)).toBe(fn);
      expect(withPayload.parse(fn)).toBe(fn);
      expect(noPayload.safeParse("not-fn").success).toBe(false);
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

  describe("Standard Schema v1 interop", () => {
    it("implements ~standard on all t schemas", () => {
      const User = t.object({ name: t.string(), age: t.int() });
      expect(isStandardSchema(User)).toBe(true);
      expect(User["~standard"].version).toBe(1);
      expect(User["~standard"].vendor).toBe("polyph");

      expect(User["~standard"].validate({ name: "Ada", age: 30 })).toEqual({
        value: { name: "Ada", age: 30 },
      });

      const fail = User["~standard"].validate({ name: "Ada", age: "thirty" });
      expect(fail.issues).toEqual([
        { message: "Expected integer", path: ["age"] },
      ]);
    });

    it("detects valid and invalid Standard Schema objects", () => {
      expect(isStandardSchema(null)).toBe(false);
      expect(isStandardSchema({})).toBe(false);
      expect(isStandardSchema({ "~standard": { version: 2 } })).toBe(false);

      const fnValidator = Object.assign(() => {}, {
        "~standard": {
          version: 1 as const,
          vendor: "external-fn",
          validate: (v: unknown) => ({ value: v }),
        },
      });
      expect(isStandardSchema(fnValidator)).toBe(true);
    });

    it("adapts external sync Standard Schema v1 validators", () => {
      const externalZodLike: StandardSchemaV1<
        { email: string },
        { email: string }
      > = {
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

      const adapted = adaptStandardSchema(externalZodLike);
      expectTypeOf<t.infer<typeof adapted>>().toEqualTypeOf<{
        email: string;
      }>();
      expect(adapted.ast).toEqual({ kind: "external", vendor: "zod" });
      expect(adapted.parse({ email: "a@b.com" })).toEqual({
        email: "a@b.com",
      });
      expect(adapted.safeParse({ email: "bad" })).toEqual({
        success: false,
        issues: [{ message: "Invalid email", path: ["email"] }],
      });
      expect(() => adapted.parse({ email: "bad" })).toThrow(
        "email: Invalid email",
      );
    });

    it("adapts external async Standard Schema v1 validators", async () => {
      const asyncValidator: StandardSchemaV1<string, string> = {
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

      const adapted = adaptStandardSchema(asyncValidator);
      expect(() => adapted.safeParse("abc")).toThrow(SchemaError);
      await expect(adapted.parseAsync("abc")).resolves.toBe("abc");
      await expect(adapted.safeParseAsync("ab")).resolves.toEqual({
        success: false,
        issues: [{ message: "Too short" }],
      });
      await expect(adapted.parseAsync("ab")).rejects.toThrow("Too short");
    });
  });

  describe("coerceStringRecord", () => {
    it("coerces number, int, boolean, optional, and default fields from strings", () => {
      const schema = t.object({
        page: t.default(t.int(), 1),
        ratio: t.optional(t.number()),
        active: t.boolean(),
        q: t.string(),
      });

      expect(
        coerceStringRecord(schema, {
          page: "3",
          ratio: "1.5",
          active: "true",
          q: "hello",
        }),
      ).toEqual({
        page: 3,
        ratio: 1.5,
        active: true,
        q: "hello",
      });
    });

    it("passes external Standard Schema objects through unchanged", () => {
      const external: StandardSchemaV1<{ count: number }> = {
        "~standard": {
          version: 1,
          vendor: "custom",
          validate: (v) => ({ value: v as { count: number } }),
        },
      };

      expect(coerceStringRecord(external, { count: "42" })).toEqual({
        count: "42",
      });
    });
  });
});
