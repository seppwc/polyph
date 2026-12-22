import { describe, expect, it } from "vitest";
import { formatIssues, SchemaError } from "../index";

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
