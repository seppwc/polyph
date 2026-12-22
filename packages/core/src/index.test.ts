import { describe, expect, it } from "vitest";
import { version } from "./index";

describe("@polyph/core", () => {
  it("exports version", () => {
    expect(version).toBe("0.1.0");
  });
});
