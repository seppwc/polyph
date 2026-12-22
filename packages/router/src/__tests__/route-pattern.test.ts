import { describe, expect, it } from "vitest";
import { RoutePattern } from "../domain/route-pattern";

describe("RoutePattern", () => {
  it("decodes URI-encoded param segments on match()", () => {
    const pattern = new RoutePattern("/users/:name");

    const result = pattern.match("/users/ada%20lovelace");

    expect(result).toEqual({
      matched: true,
      params: { name: "ada lovelace" },
      score: 11,
    });
  });

  it("encodes special characters in params on format()", () => {
    const pattern = new RoutePattern("/users/:name");

    const formatted = pattern.format({ name: "ada lovelace" });

    expect(formatted).toBe("/users/ada%20lovelace");
  });

  it("throws when a required param is missing on format()", () => {
    const pattern = new RoutePattern("/users/:name");

    expect(() => pattern.format({})).toThrow(
      'Missing required route param ":name" for pattern "/users/:name".',
    );
  });
});
