import { describe, expect, it } from "vitest";
import { t, version } from "./index";

describe("@polyph/core", () => {
  it("exports version", () => {
    expect(version).toBe("0.1.0");
  });

  it("re-exports t schema builder from @polyph/schema", () => {
    const User = t.object({ name: t.string() });
    expect(User.parse({ name: "Ada" })).toEqual({ name: "Ada" });
  });
});
