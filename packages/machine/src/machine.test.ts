import { afterEach, describe, expect, it, vi } from "vitest";
import { machine, type TraceEvent } from "./index";

describe("@polyph/machine", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("initializes state, ctx from props factory, and snapshot", () => {
    const m = machine(
      {
        initial: "ready",
        ctx: (props: { initialCount: number }) => ({
          count: props.initialCount,
        }),
        states: {
          ready: {},
        },
      },
      { props: { initialCount: 5 } },
    );

    expect(m.state).toBe("ready");
    expect(m.ctx).toEqual({ count: 5 });
    expect(m.snapshot()).toEqual({ state: "ready", ctx: { count: 5 } });
  });

  it("runs initial enter hook with initial ctx and env.props", () => {
    const enterSpy = vi.fn();

    machine(
      {
        initial: "ready",
        ctx: (props: { initialCount: number }) => ({
          count: props.initialCount,
        }),
        states: {
          ready: { enter: enterSpy },
        },
      },
      { props: { initialCount: 5 } },
    );

    expect(enterSpy).toHaveBeenCalledTimes(1);
    expect(enterSpy).toHaveBeenCalledWith(
      { count: 5 },
      expect.objectContaining({ props: { initialCount: 5 } }),
    );
  });

  it("passes stores in env to enter, guard, and assign", () => {
    const seenStores: Array<string> = [];
    const m = machine(
      {
        initial: "idle",
        ctx: { count: 0 },
        states: {
          idle: {
            enter: (_, env) => {
              seenStores.push(`enter:${env.stores.label}`);
            },
            on: {
              inc: {
                guard: (_, env) => {
                  seenStores.push(`guard:${env.stores.label}`);
                  return true;
                },
                assign: (ctx, env) => {
                  seenStores.push(`assign:${env.stores.label}`);
                  return { count: ctx.count + 1 };
                },
              },
            },
          },
        },
      },
      { stores: { label: "main" } },
    );

    m.send("inc");

    expect(seenStores).toEqual(["enter:main", "guard:main", "assign:main"]);
  });

  it("passes nav in env to enter hooks", () => {
    const goSpy = vi.fn();
    const m = machine(
      {
        initial: "idle",
        ctx: {},
        states: {
          idle: { on: { go: { to: "done" } } },
          done: {
            enter: (_, env) => {
              env.nav.go("/done");
            },
          },
        },
      },
      { nav: { go: goSpy } },
    );

    m.send("go");

    expect(goSpy).toHaveBeenCalledWith("/done");
  });

  it("updates ctx on internal transition without calling exit or re-entering", () => {
    const enterSpy = vi.fn();
    const exitSpy = vi.fn();
    const m = machine({
      initial: "idle",
      ctx: { count: 0 },
      states: {
        idle: {
          enter: enterSpy,
          exit: exitSpy,
          on: {
            increment: {
              assign: (ctx, env) => ({
                count: ctx.count + (typeof env.event === "number" ? env.event : 1),
              }),
            },
          },
        },
      },
    });

    const handled = m.send("increment", 3);

    expect(handled).toBe(true);
    expect(m.ctx.count).toBe(3);
    expect(exitSpy).not.toHaveBeenCalled();
    expect(enterSpy).toHaveBeenCalledTimes(1);
  });

  it("returns a stable handler from on(event) that forwards payloads", () => {
    const m = machine({
      initial: "idle",
      ctx: { count: 0 },
      states: {
        idle: {
          on: {
            increment: {
              assign: (ctx, env) => ({
                count: ctx.count + (typeof env.event === "number" ? env.event : 1),
              }),
            },
          },
        },
      },
    });
    const handler = m.on("increment");

    handler(4);

    expect(m.on("increment")).toBe(handler);
    expect(m.ctx.count).toBe(4);
  });

  it("evaluates can() for known, unknown, and payload-guarded events", () => {
    const m = machine({
      initial: "idle",
      ctx: { count: 0 },
      states: {
        idle: {
          on: {
            add: {
              guard: (_, env) => typeof env.event === "number" && env.event > 0,
            },
          },
        },
      },
    });

    expect(m.can("add", 2)).toBe(true);
    expect(m.can("add", 0)).toBe(false);
    expect(m.can("unknown")).toBe(false);
  });

  it("blocks transition when guard returns false", () => {
    const m = machine({
      initial: "idle",
      ctx: { count: 2 },
      states: {
        idle: {
          on: {
            increment: {
              guard: (ctx) => ctx.count < 2,
              assign: (ctx) => ({ count: ctx.count + 1 }),
            },
          },
        },
      },
    });

    const handled = m.send("increment");

    expect(handled).toBe(false);
    expect(m.ctx.count).toBe(2);
  });

  it("returns false from can() when machine is stopped", () => {
    const m = machine({
      initial: "idle",
      ctx: {},
      states: {
        idle: { on: { go: { to: "done" } } },
        done: {},
      },
    });

    m.stop();

    expect(m.can("go")).toBe(false);
  });

  it("calls exit with previous ctx and enter with updated ctx on external self-transition", () => {
    const calls: Array<string> = [];
    const m = machine({
      initial: "active",
      ctx: { count: 0 },
      states: {
        active: {
          enter: (ctx) => calls.push(`enter:${ctx.count}`),
          exit: (ctx) => calls.push(`exit:${ctx.count}`),
          on: {
            refresh: {
              to: "active",
              assign: (ctx) => ({ count: ctx.count + 1 }),
            },
          },
        },
      },
    });

    m.send("refresh");

    expect(calls).toEqual(["enter:0", "exit:0", "enter:1"]);
  });

  it.each([
    {
      label: "unchanged properties",
      assign: (ctx: { count: number }) => ({ count: ctx.count }),
    },
    {
      label: "void return",
      assign: () => {},
    },
  ])("preserves ctx reference when assign produces $label", ({ assign }) => {
    const m = machine({
      initial: "ready",
      ctx: { count: 0 },
      states: {
        ready: {
          on: { noop: { assign } },
        },
      },
    });
    const initialCtx = m.ctx;

    m.send("noop");

    expect(m.ctx).toBe(initialCtx);
  });

  it("preserves structural sharing for untouched properties when ctx updates", () => {
    const nested = { theme: "dark" };
    const m = machine({
      initial: "ready",
      ctx: { count: 0, prefs: nested },
      states: {
        ready: {
          on: {
            inc: { assign: (ctx) => ({ count: ctx.count + 1 }) },
          },
        },
      },
    });
    const initialCtx = m.ctx;

    m.send("inc");

    expect(m.ctx).not.toBe(initialCtx);
    expect(m.ctx.count).toBe(1);
    expect(m.ctx.prefs).toBe(nested);
  });

  it("freezes ctx so direct mutation throws TypeError", () => {
    const m = machine({
      initial: "ready",
      ctx: { count: 0 },
      states: { ready: {} },
    });

    expect(() => {
      (m.ctx as { count: number }).count = 99;
    }).toThrow(TypeError);
  });

  it("prevents double-submit while invoke is in flight", async () => {
    let resolveSave!: (value: { id: string }) => void;
    const saveSpy = vi.fn(
      (_title: string) =>
        new Promise<{ id: string }>((resolve) => {
          resolveSave = resolve;
        }),
    );
    const m = machine({
      initial: "editing",
      ctx: { title: "Buy milk", savedId: null as string | null },
      states: {
        editing: {
          on: {
            submit: { to: "saving" },
          },
        },
        saving: {
          invoke: {
            src: (ctx) => saveSpy(ctx.title),
            onDone: {
              to: "saved",
              assign: (_, env) => ({ savedId: env.event.id }),
            },
            onError: { to: "editing" },
          },
        },
        saved: {},
      },
    });

    m.send("submit");
    const secondHandled = m.send("submit");
    resolveSave({ id: "todo-1" });
    await flushMicrotasks();

    expect(secondHandled).toBe(false);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(m.state).toBe("saved");
    expect(m.ctx.savedId).toBe("todo-1");
  });

  it("transitions to onDone when invoke.src returns a synchronous value", async () => {
    const m = machine({
      initial: "loading",
      ctx: { result: "" },
      states: {
        loading: {
          invoke: {
            src: () => "sync-ok",
            onDone: {
              to: "done",
              assign: (_, env) => ({ result: env.event }),
            },
            onError: { to: "failed" },
          },
        },
        done: {},
        failed: {},
      },
    });

    await flushMicrotasks();

    expect(m.state).toBe("done");
    expect(m.ctx.result).toBe("sync-ok");
  });

  it.each([
    {
      label: "rejects with an Error",
      src: async () => {
        throw new Error("Network failure");
      },
      expectedError: "Network failure",
    },
    {
      label: "throws a non-Error synchronously",
      src: () => {
        throw "Sync boom";
      },
      expectedError: "Sync boom",
    },
  ])("transitions to onError when invoke $label", async ({ src, expectedError }) => {
    const m = machine({
      initial: "idle",
      ctx: { error: null as string | null },
      states: {
        idle: { on: { run: { to: "loading" } } },
        loading: {
          invoke: {
            src,
            onDone: { to: "idle" },
            onError: {
              to: "idle",
              assign: (_, env) => ({ error: env.error.message }),
            },
          },
        },
      },
    });

    m.send("run");
    await flushMicrotasks();

    expect(m.state).toBe("idle");
    expect(m.ctx.error).toBe(expectedError);
  });

  it("ignores stale invoke resolution if state exited before completion", async () => {
    let resolveFetch!: (val: string) => void;
    const m = machine({
      initial: "loading",
      ctx: { result: null as string | null },
      states: {
        loading: {
          on: { cancel: { to: "cancelled" } },
          invoke: {
            src: () =>
              new Promise<string>((resolve) => {
                resolveFetch = resolve;
              }),
            onDone: {
              to: "done",
              assign: (_, env) => ({ result: env.event }),
            },
            onError: { to: "cancelled" },
          },
        },
        cancelled: {},
        done: {},
      },
    });

    m.send("cancel");
    resolveFetch("late-data");
    await flushMicrotasks();

    expect(m.state).toBe("cancelled");
    expect(m.ctx.result).toBeNull();
  });

  it("ignores stale invoke rejection if state exited before rejection", async () => {
    let rejectFetch!: (err: Error) => void;
    const m = machine({
      initial: "loading",
      ctx: { error: null as string | null },
      states: {
        loading: {
          on: { cancel: { to: "cancelled" } },
          invoke: {
            src: () =>
              new Promise<string>((_, reject) => {
                rejectFetch = reject;
              }),
            onDone: { to: "done" },
            onError: {
              to: "failed",
              assign: (_, env) => ({ error: env.error.message }),
            },
          },
        },
        cancelled: {},
        failed: {},
        done: {},
      },
    });

    m.send("cancel");
    rejectFetch(new Error("late-error"));
    await flushMicrotasks();

    expect(m.state).toBe("cancelled");
    expect(m.ctx.error).toBeNull();
  });

  it.each(["resolve", "reject"] as const)(
    "ignores in-flight invoke %s after stop() is called",
    async (outcome) => {
      let resolveFetch!: (val: string) => void;
      let rejectFetch!: (err: Error) => void;
      const m = machine({
        initial: "loading",
        ctx: {},
        states: {
          loading: {
            invoke: {
              src: () =>
                new Promise<string>((resolve, reject) => {
                  resolveFetch = resolve;
                  rejectFetch = reject;
                }),
              onDone: { to: "done" },
              onError: { to: "failed" },
            },
          },
          done: {},
          failed: {},
        },
      });

      m.stop();
      if (outcome === "resolve") {
        resolveFetch("ok");
      } else {
        rejectFetch(new Error("boom"));
      }
      await flushMicrotasks();

      expect(m.state).toBe("loading");
    },
  );

  it("transitions via after timer once delay elapses", () => {
    vi.useFakeTimers();
    const m = machine({
      initial: "waiting",
      ctx: {},
      states: {
        waiting: { after: { 250: { to: "timeout" } } },
        timeout: {},
      },
    });

    vi.advanceTimersByTime(249);
    expect(m.state).toBe("waiting");

    vi.advanceTimersByTime(1);
    expect(m.state).toBe("timeout");
  });

  it("resets after timer on external self-transition", () => {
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
          },
          after: { 250: { to: "idle" } },
        },
      },
    });

    m.send("type", "a");
    vi.advanceTimersByTime(200);
    m.send("type", "ab");
    vi.advanceTimersByTime(200);

    expect(m.state).toBe("debouncing");
    expect(m.ctx.text).toBe("ab");

    vi.advanceTimersByTime(50);
    expect(m.state).toBe("idle");
  });

  it("cancels pending after timers when stop() is called", () => {
    vi.useFakeTimers();
    const m = machine({
      initial: "waiting",
      ctx: {},
      states: {
        waiting: { after: { 100: { to: "timeout" } } },
        timeout: {},
      },
    });

    m.stop();
    vi.advanceTimersByTime(200);

    expect(m.state).toBe("waiting");
  });

  it("skips after and invoke when enter triggers an immediate external transition", async () => {
    vi.useFakeTimers();
    const invokeSpy = vi.fn(async () => "never");
    const m = machine({
      initial: "start",
      ctx: {},
      states: {
        start: { on: { next: { to: "redirect" } } },
        redirect: {
          enter: () => {
            m.send("bypass");
          },
          on: { bypass: { to: "final" } },
          after: { 50: { to: "timedOut" } },
          invoke: {
            src: invokeSpy,
            onDone: { to: "timedOut" },
            onError: { to: "timedOut" },
          },
        },
        final: {},
        timedOut: {},
      },
    });

    m.send("next");
    vi.advanceTimersByTime(100);
    await flushMicrotasks();

    expect(m.state).toBe("final");
    expect(invokeSpy).not.toHaveBeenCalled();
  });

  it("notifies subscribers with snapshot on transitions", () => {
    const snapshots: Array<{ state: string; ctx: { count: number } }> = [];
    const m = machine({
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
        done: {},
      },
    });
    m.subscribe((snap) => snapshots.push(snap));

    m.send("go");

    expect(snapshots).toEqual([{ state: "done", ctx: { count: 1 } }]);
  });

  it("stops notifying a listener after unsubscribe() is called", () => {
    const snapshots: Array<{ state: string; ctx: Record<string, unknown> }> = [];
    const m = machine({
      initial: "idle",
      ctx: {},
      states: {
        idle: { on: { go: { to: "done" } } },
        done: {},
      },
    });
    const unsub = m.subscribe((snap) => snapshots.push(snap));

    unsub();
    m.send("go");

    expect(snapshots).toEqual([]);
  });

  it.each([
    {
      label: "guard block",
      act: (m: { send: (e: string, p?: unknown) => boolean; stop: () => void }) => {
        m.send("unlock", "wrong");
      },
      expectedEvent: {
        type: "blocked",
        state: "locked",
        event: "unlock",
        payload: "wrong",
        reason: "guard",
      },
    },
    {
      label: "unknown event",
      act: (m: { send: (e: string, p?: unknown) => boolean; stop: () => void }) => {
        m.send("nonexistent");
      },
      expectedEvent: {
        type: "ignored",
        state: "locked",
        event: "nonexistent",
        reason: "no-transition",
      },
    },
    {
      label: "transition",
      act: (m: { send: (e: string, p?: unknown) => boolean; stop: () => void }) => {
        m.send("unlock", "secret");
      },
      expectedEvent: {
        type: "transition",
        from: "locked",
        to: "unlocked",
        event: "unlock",
        payload: "secret",
      },
    },
    {
      label: "event after stop",
      act: (m: { send: (e: string, p?: unknown) => boolean; stop: () => void }) => {
        m.stop();
        m.send("unlock", "secret");
      },
      expectedEvent: {
        type: "ignored",
        state: "locked",
        event: "unlock",
        reason: "stopped",
      },
    },
  ])("records trace event for $label", ({ act, expectedEvent }) => {
    const m = machine({
      initial: "locked",
      ctx: {},
      states: {
        locked: {
          on: {
            unlock: {
              to: "unlocked",
              guard: (_, env) => env.event === "secret",
            },
          },
        },
        unlocked: {},
      },
    });

    act(m);

    expect(m.trace()[1]).toMatchObject(expectedEvent);
  });

  it("streams every trace event to onTrace callback", () => {
    const streamed: Array<TraceEvent> = [];
    const m = machine(
      {
        initial: "idle",
        ctx: {},
        states: {
          idle: { on: { go: { to: "done" } } },
          done: {},
        },
      },
      { onTrace: (ev) => streamed.push(ev) },
    );

    m.send("go");

    expect(streamed).toEqual(m.trace());
    expect(streamed.map((e) => e.type)).toEqual(["init", "transition"]);
  });

  it("evicts oldest trace entries when maxTraceLength is exceeded", () => {
    const m = machine(
      {
        initial: "a",
        ctx: { n: 0 },
        states: {
          a: {
            on: {
              inc: { assign: (ctx) => ({ n: ctx.n + 1 }) },
            },
          },
        },
      },
      { maxTraceLength: 2 },
    );

    m.send("inc");
    m.send("inc");

    const log = m.trace();
    expect(log).toHaveLength(2);
    expect(log.map((e) => e.type)).toEqual(["transition", "transition"]);
  });

  it("uses custom clock for trace event timestamps", () => {
    let ticks = 0;
    const m = machine(
      {
        initial: "idle",
        ctx: {},
        states: {
          idle: { on: { go: { to: "done" } } },
          done: {},
        },
      },
      { clock: () => ++ticks * 100 },
    );

    m.send("go");

    expect(m.trace().map((e) => e.timestamp)).toEqual([100, 200]);
  });

  it("returns a defensive copy from trace()", () => {
    const m = machine({
      initial: "idle",
      ctx: {},
      states: { idle: {} },
    });
    const copy = m.trace() as Array<TraceEvent>;

    copy.pop();

    expect(m.trace()).toHaveLength(1);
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
            } as never,
          },
        },
      }),
    ).toThrow(/onError.*POLYPH410/);
  });

  it.each([
    {
      label: "missing states object",
      def: { initial: "idle", ctx: {}, states: null } as never,
      pattern: /requires a states object/,
    },
    {
      label: "non-existent initial state",
      def: { initial: "missing", ctx: {}, states: { idle: {} } } as never,
      pattern: /Invalid initial state "missing"/,
    },
    {
      label: "unknown target in on transition",
      def: {
        initial: "idle",
        ctx: {},
        states: { idle: { on: { go: { to: "ghost" } } } },
      } as never,
      pattern: /Invalid transition target "ghost".*states\.idle\.on\.go/,
    },
    {
      label: "unknown target in invoke.onDone",
      def: {
        initial: "loading",
        ctx: {},
        states: {
          loading: {
            invoke: {
              src: async () => "ok",
              onDone: { to: "ghost" },
              onError: { to: "loading" },
            },
          },
        },
      } as never,
      pattern: /Invalid transition target "ghost".*invoke\.onDone/,
    },
    {
      label: "unknown target in invoke.onError",
      def: {
        initial: "loading",
        ctx: {},
        states: {
          loading: {
            invoke: {
              src: async () => "ok",
              onDone: { to: "loading" },
              onError: { to: "ghost" },
            },
          },
        },
      } as never,
      pattern: /Invalid transition target "ghost".*invoke\.onError/,
    },
    {
      label: "unknown target in after transition",
      def: {
        initial: "idle",
        ctx: {},
        states: { idle: { after: { 100: { to: "ghost" } } } },
      } as never,
      pattern: /Invalid transition target "ghost".*after\.100/,
    },
    {
      label: "negative after delay",
      def: {
        initial: "idle",
        ctx: {},
        states: { idle: { after: { [-1]: { to: "idle" } } } },
      } as never,
      pattern: /Invalid after delay "-1"/,
    },
    {
      label: "non-numeric after delay",
      def: {
        initial: "idle",
        ctx: {},
        states: { idle: { after: { abc: { to: "idle" } } } },
      } as never,
      pattern: /Invalid after delay "abc"/,
    },
    {
      label: "non-function invoke.src",
      def: {
        initial: "loading",
        ctx: {},
        states: {
          loading: {
            invoke: {
              src: "not-a-fn",
              onDone: { to: "loading" },
              onError: { to: "loading" },
            },
          },
        },
      } as never,
      pattern: /invoke\.src" must be a function/,
    },
    {
      label: "missing invoke.onDone",
      def: {
        initial: "loading",
        ctx: {},
        states: {
          loading: {
            invoke: {
              src: async () => "ok",
              onError: { to: "loading" },
            },
          },
        },
      } as never,
      pattern: /missing required "onDone" transition/,
    },
  ])("throws on invalid definition: $label", ({ def, pattern }) => {
    expect(() => machine(def)).toThrow(pattern);
  });

  async function flushMicrotasks(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
  }
});
