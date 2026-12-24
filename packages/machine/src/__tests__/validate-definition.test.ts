import { describe, expect, it } from "vitest";
import { validateDefinition } from "../validation/validate-definition";

describe("validateDefinition", () => {
  it("requires onError on invoke at runtime (POLYPH410)", () => {
    expect(() =>
      validateDefinition({
        initial: "loading",
        ctx: {},
        states: {
          loading: {
            invoke: {
              run: async () => "ok",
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
        events: { go: null },
        states: { idle: { on: { go: { to: "ghost" } } } },
      } as never,
      pattern: /Invalid transition target "ghost".*states\.idle\.on\.go/,
    },
    {
      label: "undeclared event in on transition",
      def: {
        initial: "idle",
        ctx: {},
        states: { idle: { on: { go: { to: "idle" } } } },
      } as never,
      pattern: /Undeclared event "go".*POLYPH411/,
    },
    {
      label: "invalid event schema",
      def: {
        initial: "idle",
        ctx: {},
        events: { go: "not-a-schema" },
        states: { idle: {} },
      } as never,
      pattern: /Invalid event schema for "go"/,
    },
    {
      label: "unknown target in invoke.onDone",
      def: {
        initial: "loading",
        ctx: {},
        states: {
          loading: {
            invoke: {
              run: async () => "ok",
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
              run: async () => "ok",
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
      label: "non-function invoke.run",
      def: {
        initial: "loading",
        ctx: {},
        states: {
          loading: {
            invoke: {
              run: "not-a-fn",
              onDone: { to: "loading" },
              onError: { to: "loading" },
            },
          },
        },
      } as never,
      pattern: /invoke\.run" must be a function/,
    },
    {
      label: "missing invoke.onDone",
      def: {
        initial: "loading",
        ctx: {},
        states: {
          loading: {
            invoke: {
              run: async () => "ok",
              onError: { to: "loading" },
            },
          },
        },
      } as never,
      pattern: /missing required "onDone" transition/,
    },
  ])("throws on invalid definition: $label", ({ def, pattern }) => {
    expect(() => validateDefinition(def)).toThrow(pattern);
  });
});
