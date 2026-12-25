import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@polyph/schema";
import { machine, type MachineInstance, type TraceEvent } from "../index";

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
        events: { inc: null },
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

  it("executes state.redirect using nav option on enter", () => {
    const goSpy = vi.fn();
    const m = machine(
      {
        initial: "idle",
        ctx: {},
        events: { go: null },
        states: {
          idle: { on: { go: { to: "done" } } },
          done: {
            redirect: () => "/done",
          },
        },
      },
      { nav: { go: goSpy } },
    );

    m.send("go");

    expect(goSpy).toHaveBeenCalledWith("/done");
  });

  it.each([false, "", null, undefined] as const)(
    "skips nav.go when state.redirect returns %s",
    (value) => {
      const goSpy = vi.fn();
      const m = machine(
        {
          initial: "idle",
          ctx: { ready: false },
          events: { go: null },
          states: {
            idle: { on: { go: { to: "done" } } },
            done: {
              redirect: (ctx) => (ctx.ready ? "/done" : value),
            },
          },
        },
        { nav: { go: goSpy } },
      );

      m.send("go");

      expect(goSpy).not.toHaveBeenCalled();
    },
  );

  it("updates ctx on internal transition without calling exit or re-entering", () => {
    const enterSpy = vi.fn();
    const exitSpy = vi.fn();
    const m = machine({
      initial: "idle",
      ctx: { count: 0 },
      events: { increment: t.number() },
      states: {
        idle: {
          enter: enterSpy,
          exit: exitSpy,
          on: {
            increment: {
              assign: (ctx, env) => ({
                count: ctx.count + env.event,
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

  it("evaluates can() for known, unknown, and payload-guarded events", () => {
    const m = machine({
      initial: "idle",
      ctx: { count: 0 },
      events: { add: t.number() },
      states: {
        idle: {
          on: {
            add: {
              guard: (_, env) => env.event > 0,
            },
          },
        },
      },
    });

    expect(m.can("add", 2)).toBe(true);
    expect(m.can("add", 0)).toBe(false);
    expect((m.can as (ev: string) => boolean)("unknown")).toBe(false);
  });

  it("blocks transition when guard returns false", () => {
    const m = machine({
      initial: "idle",
      ctx: { count: 2 },
      events: { increment: null },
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
      events: { go: null },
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
      events: { refresh: null },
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
      events: { noop: null },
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
      events: { inc: null },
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
      events: { submit: null },
      states: {
        editing: {
          on: {
            submit: { to: "saving" },
          },
        },
        saving: {
          invoke: {
            run: (ctx) => saveSpy(ctx.title),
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

  it("transitions to onDone when invoke.run returns a synchronous value", async () => {
    const m = machine({
      initial: "loading",
      ctx: { result: "" },
      states: {
        loading: {
          invoke: {
            run: () => "sync-ok",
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
      run: async () => {
        throw new Error("Network failure");
      },
      expectedError: "Network failure",
    },
    {
      label: "throws a non-Error synchronously",
      run: () => {
        throw "Sync boom";
      },
      expectedError: "Sync boom",
    },
  ])("transitions to onError when invoke $label", async ({ run, expectedError }) => {
    const m = machine({
      initial: "idle",
      ctx: { error: null as string | null },
      events: { run: null },
      states: {
        idle: { on: { run: { to: "loading" } } },
        loading: {
          invoke: {
            run,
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
      events: { cancel: null },
      states: {
        loading: {
          on: { cancel: { to: "cancelled" } },
          invoke: {
            run: () =>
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
      events: { cancel: null },
      states: {
        loading: {
          on: { cancel: { to: "cancelled" } },
          invoke: {
            run: () =>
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
              run: () =>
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
      events: { type: t.string() },
      states: {
        idle: {
          on: {
            type: {
              to: "debouncing",
              assign: (_, env) => ({ text: env.event }),
            },
          },
        },
        debouncing: {
          on: {
            type: {
              to: "debouncing",
              assign: (_, env) => ({ text: env.event }),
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
      events: { next: null, bypass: null },
      states: {
        start: { on: { next: { to: "redirect" } } },
        redirect: {
          enter: () => {
            m.send("bypass");
          },
          on: { bypass: { to: "final" } },
          after: { 50: { to: "timedOut" } },
          invoke: {
            run: invokeSpy,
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
      events: { go: null },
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
      events: { go: null },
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
      events: { unlock: t.string() },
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

    act(m as unknown as Parameters<typeof act>[0]);

    expect(m.trace()[1]).toMatchObject(expectedEvent);
  });

  it("integrates trace options (onTrace, maxTraceLength, clock)", () => {
    let ticks = 0;
    const streamed: Array<TraceEvent> = [];
    const m = machine(
      {
        initial: "idle",
        ctx: { n: 0 },
        events: { inc: null },
        states: {
          idle: {
            on: {
              inc: { assign: (ctx) => ({ n: ctx.n + 1 }) },
            },
          },
        },
      },
      {
        maxTraceLength: 2,
        clock: () => ++ticks * 100,
        onTrace: (ev) => streamed.push(ev),
      },
    );

    m.send("inc");
    m.send("inc");

    expect(m.trace()).toHaveLength(2);
    expect(m.trace().map((e) => e.timestamp)).toEqual([200, 300]);
    expect(streamed).toHaveLength(3);
  });

  it("passes triggering event to bound invoke.run and cancels on state exit", async () => {
    const cancelSpy = vi.fn();
    let resolveRun!: (v: unknown) => void;
    const receivedSources: Array<{ props: unknown; ctx: unknown; event: unknown }> = [];

    const m = machine(
      {
        initial: "idle",
        ctx: { prefix: "hello", result: "" },
        events: {
          save: t.object({ name: t.string() }),
          cancel: null,
        },
        states: {
          idle: {
            on: { save: { to: "saving" } },
          },
          saving: {
            on: { cancel: { to: "idle" } },
            invoke: {
              run: {
                kind: "bound-write",
                endpoint: {
                  kind: "write",
                  run: async () => "ok",
                },
                select: ({ props, ctx, event }) => {
                  receivedSources.push({ props, ctx, event });
                  return { id: props.id, title: event?.name ?? "" };
                },
              },
              onDone: {
                to: "idle",
                assign: (_, env) => ({ result: String(env.event) }),
              },
              onError: { to: "idle" },
            },
          },
        },
      },
      {
        props: { id: "42" },
        runEndpoint: (target, source) => {
          if (target.kind === "bound-write") {
            target.select(source);
          }
          return {
            promise: new Promise((resolve) => {
              resolveRun = resolve;
            }),
            cancel: cancelSpy,
          };
        },
      },
    );

    m.send("save", { name: "World" });
    expect(m.state).toBe("saving");
    expect(receivedSources).toEqual([
      {
        props: { id: "42" },
        ctx: { prefix: "hello", result: "" },
        event: { name: "World" },
      },
    ]);

    m.send("cancel");
    expect(m.state).toBe("idle");
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    resolveRun("late");
    await flushMicrotasks();
    expect(m.ctx.result).toBe("");
  });

  it("validates event payloads at runtime in development and tests", () => {
    const m = machine({
      initial: "idle",
      ctx: { name: "" },
      events: {
        save: t.object({ name: t.string() }),
        cancel: null,
      },
      states: {
        idle: {
          on: {
            save: { assign: (_, env) => ({ name: env.event.name }) },
            cancel: {},
          },
        },
      },
    });

    expect(() => (m.send as (e: string, p?: unknown) => boolean)("save", { name: 123 })).toThrow();
    expect(() => (m.send as (e: string, p?: unknown) => boolean)("save")).toThrow();
    expect(() => (m.send as (e: string, p?: unknown) => boolean)("cancel", "unexpected")).toThrow(
      /does not accept a payload/,
    );

    expect(m.send("save", { name: "Ada" })).toBe(true);
    expect(m.ctx.name).toBe("Ada");
    expect(m.send("cancel")).toBe(true);
  });

  it("accepts invalid event payloads when NODE_ENV is production", () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const m = machine({
        initial: "idle",
        ctx: { count: 0 },
        events: { inc: t.number() },
        states: {
          idle: {
            on: { inc: { assign: (ctx) => ({ count: ctx.count + 1 }) } },
          },
        },
      });

      expect((m.send as (e: string, p?: unknown) => boolean)("inc", "bad")).toBe(true);
      expect(m.ctx.count).toBe(1);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it("queues an event sent mid-transition until the transition completes", () => {
    vi.useFakeTimers();
    const m = machine(
      {
        initial: "a",
        ctx: {},
        events: { next: null },
        states: {
          a: { on: { next: { to: "b" } } },
          b: {
            on: { next: { to: "c" } },
            after: { 10: { to: "stale" } },
          },
          c: {},
          stale: {},
        },
      },
      {
        onTrace: (ev) => {
          if (ev.type === "transition" && ev.to === "b") m.send("next");
        },
      },
    );

    m.send("next");
    vi.advanceTimersByTime(10);

    expect(m.state).toBe("c");
    vi.useRealTimers();
  });

  it("applies an event sent from exit to the state being entered", () => {
    const m: MachineInstance<Record<string, never>, string, { go: null; next: null }> =
      machine({
        initial: "a",
        ctx: {},
        events: { go: null, next: null },
        states: {
          a: { on: { go: { to: "b" } }, exit: () => void m.send("next") },
          b: { on: { next: { to: "c" } } },
          c: {},
        },
      });

    m.send("go");

    expect(m.state).toBe("c");
  });

  it("runs queued events even when the transition that queued them throws", () => {
    const m = machine(
      {
        initial: "a",
        ctx: { count: 0 },
        events: { go: null, inc: null },
        states: {
          a: { on: { go: { to: "b" } } },
          b: {
            enter: () => {
              throw new Error("enter failed");
            },
            on: { inc: { assign: (ctx) => ({ count: ctx.count + 1 }) } },
          },
        },
      },
      {
        onTrace: (ev) => {
          if (ev.type === "transition" && ev.to === "b" && ev.event === "go") {
            m.send("inc");
          }
        },
      },
    );

    expect(() => m.send("go")).toThrow("enter failed");

    expect(m.ctx.count).toBe(1);
    expect(m.send("inc")).toBe(true);
  });

  it.each(["assign", "exit"] as const)(
    "keeps the current state's timers when %s throws",
    (callback) => {
      vi.useFakeTimers();
      const fail = () => {
        throw new Error("callback failed");
      };
      const m = machine({
        initial: "a",
        ctx: {},
        events: { go: null },
        states: {
          a: {
            exit: callback === "exit" ? fail : undefined,
            on: { go: { to: "b", assign: callback === "assign" ? fail : undefined } },
            after: { 10: { assign: () => ({ ticked: true }) } },
          },
          b: {},
        },
      });

      expect(() => m.send("go")).toThrow("callback failed");
      vi.advanceTimersByTime(10);

      expect(m.state).toBe("a");
      expect(m.ctx).toEqual({ ticked: true });
      vi.useRealTimers();
    },
  );

  it("applies event payload defaults when NODE_ENV is production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const m = machine({
      initial: "idle",
      ctx: { amount: 0 },
      events: { add: t.default(t.number(), 5) },
      states: {
        idle: { on: { add: { assign: (_, env) => ({ amount: env.event }) } } },
      },
    });

    m.send("add");

    expect(m.ctx.amount).toBe(5);
    vi.unstubAllEnvs();
  });

  it("reports completed transitions to onTransition in order", () => {
    const completed: string[] = [];
    const m = machine(
      {
        initial: "a",
        ctx: {},
        events: { go: null, next: null },
        states: {
          a: { on: { go: { to: "b" } } },
          b: { on: { next: { to: "c" } } },
          c: {},
        },
      },
      {
        onTransition: ({ event }) => {
          completed.push(`${event}:${m.state}`);
          if (event === "go") m.send("next");
        },
      },
    );

    m.send("go");

    expect(completed).toEqual(["go:b", "next:c"]);
  });

  it("types transition targets as the machine's own states", () => {
    const define = () =>
      machine({
        initial: "idle",
        ctx: {},
        events: { save: null },
        states: {
          // @ts-expect-error "savng" is not a state
          idle: { on: { save: { to: "savng" } } },
          saving: {},
        },
      });

    expect(define).toThrow('Invalid transition target "savng"');
  });

  it("runs effect with the typed event after assign and before the next enter", () => {
    const calls: string[] = [];
    const m = machine({
      initial: "editing",
      ctx: { name: "" },
      events: { save: t.object({ name: t.string() }) },
      states: {
        editing: {
          exit: () => void calls.push("exit"),
          on: {
            save: {
              to: "saved",
              assign: (_, env) => ({ name: env.event.name }),
              effect: (ctx, env) =>
                void calls.push(`effect ${ctx.name} ${env.event.name.length}`),
            },
          },
        },
        saved: { enter: () => void calls.push("enter") },
      },
    });

    m.send("save", { name: "Ada" });

    expect(calls).toEqual(["exit", "effect Ada 3", "enter"]);
  });

  it("does not run effect when the guard blocks the transition", () => {
    const effect = vi.fn();
    const m = machine({
      initial: "idle",
      ctx: {},
      events: { save: null },
      states: { idle: { on: { save: { guard: () => false, effect } } } },
    });

    m.send("save");

    expect(effect).not.toHaveBeenCalled();
  });

  async function flushMicrotasks(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
  }

  it("keeps literals returned by assign as narrow as ctx declares them", () => {
    const editor = machine({
      initial: "open",
      ctx: { mode: "view" as "view" | "edit" },
      events: { edit: null, typo: null },
      states: {
        open: {
          on: {
            edit: { assign: () => ({ mode: "edit" }) },
            // @ts-expect-error "edti" is not a mode
            typo: { assign: () => ({ mode: "edti" }) },
          },
        },
      },
    });

    editor.send("edit");

    expect(editor.ctx.mode).toBe("edit");
  });
});
