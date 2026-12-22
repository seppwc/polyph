import { afterEach, describe, expect, it, vi } from "vitest";
import { machine, type TraceEvent } from "./index";

describe("@polyph/machine", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("initializes state, ctx, snapshot, and runs initial enter", () => {
    const enterSpy = vi.fn();
    const m = machine(
      {
        initial: "ready",
        ctx: (props: { initialCount: number }) => ({
          count: props.initialCount,
        }),
        states: {
          ready: {
            enter: enterSpy,
          },
        },
      },
      { props: { initialCount: 5 } },
    );

    expect(m.state).toBe("ready");
    expect(m.ctx).toEqual({ count: 5 });
    expect(m.snapshot()).toEqual({ state: "ready", ctx: { count: 5 } });
    expect(enterSpy).toHaveBeenCalledTimes(1);
    expect(enterSpy.mock.calls[0]?.[0]).toEqual({ count: 5 });
    expect(enterSpy.mock.calls[0]?.[1]?.props).toEqual({ initialCount: 5 });
  });

  it("handles internal assign transitions, guards, send, on, and can", () => {
    const exitSpy = vi.fn();
    const enterSpy = vi.fn();

    const m = machine({
      initial: "idle",
      ctx: { count: 0 },
      states: {
        idle: {
          enter: enterSpy,
          exit: exitSpy,
          on: {
            increment: {
              guard: (ctx) => ctx.count < 2,
              assign: (ctx, env) => ({
                count: ctx.count + (typeof env.event === "number" ? env.event : 1),
              }),
            },
          },
        },
      },
    });

    // enter runs once on init
    expect(enterSpy).toHaveBeenCalledTimes(1);
    expect(m.can("increment")).toBe(true);
    expect(m.can("unknown")).toBe(false);

    // on(event) returns a stable handler reference
    const onIncrement = m.on("increment");
    expect(m.on("increment")).toBe(onIncrement);

    onIncrement();
    expect(m.ctx.count).toBe(1);
    // Internal transition does not exit/re-enter
    expect(exitSpy).not.toHaveBeenCalled();
    expect(enterSpy).toHaveBeenCalledTimes(1);

    expect(m.send("increment", 1)).toBe(true);
    expect(m.ctx.count).toBe(2);

    // Guard blocks further increments
    expect(m.can("increment")).toBe(false);
    expect(m.send("increment")).toBe(false);
    expect(m.ctx.count).toBe(2);
  });

  it("prevents double-submit while invoke is in flight", async () => {
    let resolveSave!: (value: { id: string }) => void;
    const saveSpy = vi.fn(
      () =>
        new Promise<{ id: string }>((resolve) => {
          resolveSave = resolve;
        }),
    );

    const m = machine({
      initial: "editing",
      ctx: { title: "Buy milk", savedId: null as string | null, error: null as string | null },
      states: {
        editing: {
          on: {
            submit: {
              to: "saving",
              guard: (ctx) => ctx.title.trim().length > 0,
            },
          },
        },
        saving: {
          invoke: {
            src: (ctx) => saveSpy(ctx.title),
            onDone: {
              to: "saved",
              assign: (_, env) => ({ savedId: env.event.id }),
            },
            onError: {
              to: "editing",
              assign: (_, env) => ({ error: env.error.message }),
            },
          },
        },
        saved: {},
      },
    });

    expect(m.can("submit")).toBe(true);
    expect(m.send("submit")).toBe(true);
    expect(m.state).toBe("saving");
    expect(m.can("submit")).toBe(false);

    // Second submit while saving is ignored
    expect(m.send("submit")).toBe(false);
    m.on("submit")();
    expect(saveSpy).toHaveBeenCalledTimes(1);

    resolveSave({ id: "todo-1" });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(m.state).toBe("saved");
    expect(m.ctx.savedId).toBe("todo-1");
  });

  it("handles invoke onError for rejected promises and synchronous throws", async () => {
    const m = machine({
      initial: "idle",
      ctx: { error: null as string | null },
      states: {
        idle: {
          on: {
            runAsync: { to: "loadingAsync" },
            runSyncThrow: { to: "loadingSyncThrow" },
          },
        },
        loadingAsync: {
          invoke: {
            src: async () => {
              throw new Error("Network failure");
            },
            onDone: { to: "idle" },
            onError: {
              to: "idle",
              assign: (_, env) => ({ error: env.error.message }),
            },
          },
        },
        loadingSyncThrow: {
          invoke: {
            src: () => {
              throw "Sync boom";
            },
            onDone: { to: "idle" },
            onError: {
              to: "idle",
              assign: (_, env) => ({ error: env.error.message }),
            },
          },
        },
      },
    });

    m.send("runAsync");
    await Promise.resolve();
    await Promise.resolve();
    expect(m.state).toBe("idle");
    expect(m.ctx.error).toBe("Network failure");

    m.send("runSyncThrow");
    await Promise.resolve();
    await Promise.resolve();
    expect(m.state).toBe("idle");
    expect(m.ctx.error).toBe("Sync boom");
  });

  it("requires onError on invoke at runtime (POLYPH410)", () => {
    expect(() =>
      machine({
        initial: "loading",
        ctx: {},
        states: {
          loading: {
            invoke: {
              src: async () => "ok",
              onDone: { to: "loading" },
            } as any,
          },
        },
      }),
    ).toThrow(/onError.*POLYPH410/);
  });

  it("ignores stale invoke results if state exited before completion", async () => {
    let resolveFetch!: (val: string) => void;
    const m = machine({
      initial: "loading",
      ctx: { result: null as string | null },
      states: {
        loading: {
          on: {
            cancel: { to: "cancelled" },
          },
          invoke: {
            src: () =>
              new Promise<string>((resolve) => {
                resolveFetch = resolve;
              }),
            onDone: {
              to: "done",
              assign: (_, env) => ({ result: env.event }),
            },
            onError: {
              to: "cancelled",
            },
          },
        },
        cancelled: {},
        done: {},
      },
    });

    expect(m.send("cancel")).toBe(true);
    expect(m.state).toBe("cancelled");

    resolveFetch("late-data");
    await Promise.resolve();
    await Promise.resolve();

    expect(m.state).toBe("cancelled");
    expect(m.ctx.result).toBeNull();
  });

  it("supports after timers and resets them on external self-transition", () => {
    vi.useFakeTimers();

    const m = machine({
      initial: "idle",
      ctx: { text: "" },
      states: {
        idle: {
          on: {
            type: {
              to: "debouncing",
              assign: (_, env) => ({ text: String(env.event) }),
            },
          },
        },
        debouncing: {
          on: {
            type: {
              to: "debouncing",
              assign: (_, env) => ({ text: String(env.event) }),
            },
            clear: {
              to: "idle",
              assign: () => ({ text: "" }),
            },
          },
          after: {
            250: { to: "idle" },
          },
        },
      },
    });

    m.send("type", "a");
    expect(m.state).toBe("debouncing");

    vi.advanceTimersByTime(200);
    expect(m.state).toBe("debouncing");

    // Self-transition resets the 250ms timer
    m.send("type", "ab");
    vi.advanceTimersByTime(200);
    expect(m.state).toBe("debouncing");
    expect(m.ctx.text).toBe("ab");

    vi.advanceTimersByTime(50);
    expect(m.state).toBe("idle");
  });

  it("preserves structural sharing and freezes ctx", () => {
    const nested = { theme: "dark" };
    const m = machine({
      initial: "ready",
      ctx: { count: 0, prefs: nested },
      states: {
        ready: {
          on: {
            noopAssign: {
              assign: (ctx) => ({ count: ctx.count }),
            },
            inc: {
              assign: (ctx) => ({ count: ctx.count + 1 }),
            },
          },
        },
      },
    });

    const initialCtx = m.ctx;
    m.send("noopAssign");
    expect(m.ctx).toBe(initialCtx);

    m.send("inc");
    expect(m.ctx).not.toBe(initialCtx);
    expect(m.ctx.count).toBe(1);
    expect(m.ctx.prefs).toBe(nested);

    expect(() => {
      (m.ctx as { count: number }).count = 99;
    }).toThrow(TypeError);
  });

  it("emits structured trace events for init, transitions, guard blocks, and ignored events", () => {
    const streamed: Array<TraceEvent> = [];
    const m = machine(
      {
        initial: "locked",
        ctx: { attempts: 0 },
        states: {
          locked: {
            on: {
              unlock: {
                to: "unlocked",
                guard: (_, env) => env.event === "secret",
              },
              fail: {
                assign: (ctx) => ({ attempts: ctx.attempts + 1 }),
              },
            },
          },
          unlocked: {},
        },
      },
      {
        onTrace: (ev) => streamed.push(ev),
      },
    );

    m.send("unlock", "wrong");
    m.send("nonexistent");
    m.send("fail");
    m.send("unlock", "secret");
    m.stop();
    m.send("fail");

    const log = m.trace();
    expect(log).toEqual(streamed);
    expect(log.map((e) => e.type)).toEqual([
      "init",
      "blocked",
      "ignored",
      "transition",
      "transition",
      "ignored",
    ]);

    expect(log[1]).toMatchObject({
      type: "blocked",
      state: "locked",
      event: "unlock",
      payload: "wrong",
      reason: "guard",
    });

    expect(log[2]).toMatchObject({
      type: "ignored",
      state: "locked",
      event: "nonexistent",
      reason: "no-transition",
    });

    expect(log[4]).toMatchObject({
      type: "transition",
      from: "locked",
      to: "unlocked",
      event: "unlock",
      payload: "secret",
    });

    expect(log[5]).toMatchObject({
      type: "ignored",
      state: "unlocked",
      event: "fail",
      reason: "stopped",
    });
  });

  it("notifies subscribers on state or ctx changes and passes nav in env", () => {
    const goSpy = vi.fn();
    const snapshots: Array<{ state: string; ctx: { count: number } }> = [];

    const m = machine(
      {
        initial: "idle",
        ctx: { count: 0 },
        states: {
          idle: {
            on: {
              go: {
                to: "done",
                assign: (ctx) => ({ count: ctx.count + 1 }),
              },
            },
          },
          done: {
            enter: (_, env) => {
              env.nav.go("/done");
            },
          },
        },
      },
      { nav: { go: goSpy } },
    );

    const unsub = m.subscribe((snap) => snapshots.push(snap));
    m.send("go");
    unsub();

    expect(snapshots).toEqual([{ state: "done", ctx: { count: 1 } }]);
    expect(goSpy).toHaveBeenCalledWith("/done");
  });
});
