import {
  coerceBooleanString,
  coerceNumberString,
} from "../coercion/string-coercion";
import { createSchema, type TSchema } from "./core";

export function string(): TSchema<string, string, { readonly kind: "string" }> {
  return createSchema({ kind: "string" }, (value) =>
    typeof value === "string"
      ? { value }
      : { issues: [{ message: "Expected string" }] },
  );
}

export function number(): TSchema<number, number, { readonly kind: "number" }> {
  return createSchema(
    { kind: "number" },
    (value) =>
      typeof value === "number" && Number.isFinite(value)
        ? { value }
        : { issues: [{ message: "Expected finite number" }] },
    { coerceString: coerceNumberString },
  );
}

export function int(): TSchema<number, number, { readonly kind: "int" }> {
  return createSchema(
    { kind: "int" },
    (value) =>
      typeof value === "number" && Number.isInteger(value)
        ? { value }
        : { issues: [{ message: "Expected integer" }] },
    { coerceString: coerceNumberString },
  );
}

export function boolean(): TSchema<
  boolean,
  boolean,
  { readonly kind: "boolean" }
> {
  return createSchema(
    { kind: "boolean" },
    (value) =>
      typeof value === "boolean"
        ? { value }
        : { issues: [{ message: "Expected boolean" }] },
    { coerceString: coerceBooleanString },
  );
}

export function date(): TSchema<Date, Date, { readonly kind: "date" }> {
  return createSchema({ kind: "date" }, (value) =>
    value instanceof Date && !Number.isNaN(value.getTime())
      ? { value }
      : { issues: [{ message: "Expected valid Date" }] },
  );
}
