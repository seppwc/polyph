import { describe, expect, it } from "vitest";
import { machine, t, version } from "./index";

describe("@polyph/core", () => {
  it("exports version", () => {
    expect(version).toBe("0.1.0");
  });

  it("re-exports t schema builder from @polyph/schema", () => {
    const User = t.object({ name: t.string() });
    expect(User.parse({ name: "Ada" })).toEqual({ name: "Ada" });
  });

  it("re-exports machine runtime from @polyph/machine", () => {
    const m = machine({
      initial: "idle",
      ctx: { count: 0 },
      states: {
        idle: {
          on: {
            inc: {
              assign: (ctx) => ({ count: ctx.count + 1 }),
            },
          },
        },
      },
    });
    m.send("inc");
    expect(m.ctx.count).toBe(1);
  });
});
