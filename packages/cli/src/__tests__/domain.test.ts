import { t, type AppSnapshot } from "polyph";
import { describe, expect, it } from "vitest";
import {
  evaluateExpectations,
  fuzzComponentContract,
  MockValidationError,
  QueryCoverageTracker,
  shrinkCounterexample,
  validateExampleMocks,
  type FuzzableComponent,
  type SequenceRunner,
} from "../index";

function makeSnapshot(overrides: Partial<AppSnapshot> = {}): AppSnapshot {
  return {
    component: "TestComp",
    state: "idle",
    ctx: {},
    a11y: [],
    query: {},
    components: [
      {
        component: "TestComp",
        state: "idle",
        ctx: {},
        emitted: [],
      },
    ],
    stores: {},
    route: null,
    ...overrides,
  };
}

describe("@polyph/cli domain policies", () => {
  it("validates endpoint-keyed mocks and rejects string keys with POLYPH550", () => {
    expect(() => validateExampleMocks({ "/api/todos": [] })).toThrow(
      MockValidationError,
    );
    expect(() =>
      validateExampleMocks(new Map([["/api/todos", []]])),
    ).toThrow(/Invalid mock key/);
  });

  it("evaluates closed expect vocabulary and reports specific failing expectation", () => {
    const snap = makeSnapshot({ state: "active", ctx: { count: 2, label: "ok" } });

    expect(evaluateExpectations({ state: "active", ctx: { count: 2 } }, snap)).toBeNull();
    expect(evaluateExpectations({ state: "idle" }, snap)?.kind).toBe("state");
    expect(evaluateExpectations({ ctx: { count: 9 } }, snap)?.kind).toBe("ctx");
    expect(
      evaluateExpectations({ unknownKey: true } as never, snap)?.kind,
    ).toBe("expect-vocabulary");
  });

  it("tracks query-status coverage and reports POLYPH540 for missing statuses", () => {
    const tracker = new QueryCoverageTracker();
    tracker.record(
      makeSnapshot({
        query: {
          q1: { key: "q1", endpoint: "read:1", args: {}, status: "loading" },
        },
      }),
    );
    tracker.record(
      makeSnapshot({
        query: {
          q1: { key: "q1", endpoint: "read:1", args: {}, status: "ready", data: [] },
        },
      }),
    );

    const failures = tracker.evaluate("Comp.polyph.tsx", "Comp", 1, []);
    expect(failures).toHaveLength(1);
    expect(failures[0]?.failingExpectation?.code).toBe("POLYPH540");
    expect(failures[0]?.failingExpectation?.message).toContain("error");
  });

  it("shrinks failing event sequences to minimal counterexamples via SequenceRunner", async () => {
    const runner: SequenceRunner = async (seq) => {
      let unlocked = false;
      let count = 0;
      for (const step of seq) {
        if (step.event === "unlock") unlocked = true;
        if (step.event === "boom" && unlocked) count = -1;
      }
      return {
        violationIndex: count < 0 ? 0 : null,
        eventLog: [],
        snapshot: makeSnapshot({ ctx: { count } }),
      };
    };

    const shrunk = await shrinkCounterexample(
      [
        { event: "noop" },
        { event: "unlock" },
        { event: "noop" },
        { event: "boom" },
        { event: "noop" },
      ],
      runner,
    );

    expect(shrunk.minimal).toEqual([{ event: "unlock" }, { event: "boom" }]);
  });

  it("fuzzes contract.never deterministically using SequenceRunner", async () => {
    const comp: FuzzableComponent = {
      displayName: "Buggy",
      stateEvents: ["unlock", "boom", "noop"],
      contract: { never: [(s) => Number(s.ctx.count) < 0] },
    };
    const runner: SequenceRunner = async (seq) => {
      let unlocked = false;
      let count = 0;
      for (const step of seq) {
        if (step.event === "unlock") unlocked = true;
        if (step.event === "boom" && unlocked) count = -1;
      }
      return {
        violationIndex: count < 0 ? 0 : null,
        eventLog: [],
        snapshot: makeSnapshot({ ctx: { count } }),
      };
    };

    const res = await fuzzComponentContract(comp, runner, {
      seed: 42,
      fuzzRuns: 30,
    });
    expect(res.passed).toBe(false);
    expect(res.failingExpectation?.counterexample).toEqual([
      { event: "unlock" },
      { event: "boom" },
    ]);
  });

  it("generates schema-valid payloads during fuzzing when comp.events is provided", async () => {
    const addSchema = t.object({ delta: t.int() });
    const comp: FuzzableComponent = {
      displayName: "TypedFuzz",
      events: {
        add: addSchema,
        reset: null,
      },
      contract: { never: [(s) => Number(s.ctx.total) < 0] },
    };
    const seenPayloads: Array<{ event: string; payload: unknown }> = [];
    const runner: SequenceRunner = async (seq) => {
      let total = 0;
      for (const step of seq) {
        seenPayloads.push({ event: step.event, payload: step.payload });
        if (step.event === "add") {
          const parsed = addSchema.parse(step.payload);
          total += parsed.delta;
        } else if (step.event === "reset") {
          expect(step.payload).toBeUndefined();
          total = 0;
        }
      }
      return {
        violationIndex: total < 0 ? 0 : null,
        eventLog: [],
        snapshot: makeSnapshot({ ctx: { total } }),
      };
    };

    const res = await fuzzComponentContract(comp, runner, {
      seed: 7,
      fuzzRuns: 20,
    });

    expect(seenPayloads.some((p) => p.event === "add")).toBe(true);
    expect(res.passed).toBe(false);
    expect(res.failingExpectation?.counterexample?.[0]?.event).toBe("add");
  });
});
