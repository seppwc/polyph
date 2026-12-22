import { describe, expect, it } from "vitest";
import { TraceLog, type TraceEvent } from "../trace/trace-log";

describe("TraceLog", () => {
  it("streams every trace event to onTrace callback", () => {
    const streamed: Array<TraceEvent> = [];
    const log = new TraceLog({
      onTrace: (ev) => streamed.push(ev),
    });

    log.recordInit("idle", {});
    log.recordTransition("idle", "done", "go", undefined, {});

    expect(streamed).toEqual(log.entries());
    expect(streamed.map((e) => e.type)).toEqual(["init", "transition"]);
  });

  it("evicts oldest trace entries when maxLength is exceeded", () => {
    const log = new TraceLog<{ n: number }, "a">({ maxLength: 2 });

    log.recordInit("a", { n: 0 });
    log.recordTransition("a", "a", "inc", undefined, { n: 1 });
    log.recordTransition("a", "a", "inc", undefined, { n: 2 });

    const entries = log.entries();
    expect(entries).toHaveLength(2);
    expect(entries.map((e) => e.type)).toEqual(["transition", "transition"]);
  });

  it("uses custom clock for trace event timestamps", () => {
    let ticks = 0;
    const log = new TraceLog({
      clock: () => ++ticks * 100,
    });

    log.recordInit("idle", {});
    log.recordTransition("idle", "done", "go", undefined, {});

    expect(log.entries().map((e) => e.timestamp)).toEqual([100, 200]);
  });

  it("returns a defensive copy from entries()", () => {
    const log = new TraceLog();
    log.recordInit("idle", {});

    const copy = log.entries() as Array<TraceEvent>;
    copy.pop();

    expect(log.entries()).toHaveLength(1);
  });

  it("records blocked and ignored events with expected fields", () => {
    const log = new TraceLog({ clock: () => 42 });

    log.recordBlocked("locked", "unlock", "wrong");
    log.recordIgnored("locked", "unknown", undefined, "no-transition");
    log.recordIgnored("locked", "unlock", "secret", "stopped");

    expect(log.entries()).toEqual([
      {
        type: "blocked",
        state: "locked",
        event: "unlock",
        payload: "wrong",
        reason: "guard",
        timestamp: 42,
      },
      {
        type: "ignored",
        state: "locked",
        event: "unknown",
        payload: undefined,
        reason: "no-transition",
        timestamp: 42,
      },
      {
        type: "ignored",
        state: "locked",
        event: "unlock",
        payload: "secret",
        reason: "stopped",
        timestamp: 42,
      },
    ]);
  });
});
