import { describe, expect, it } from "vitest";
import {
  buildHiddenBugReport,
  countNonEmptyLines,
  createBenchmarkRunRecord,
  createTaskAttempt,
  formatSummaryMarkdown,
} from "../recorder";

describe("benchmark metric recorder", () => {
  it("counts non-empty lines accurately", () => {
    const src = "line 1\n\n  \nline 2\nline 3\n";

    const count = countNonEmptyLines(src);

    expect(count).toBe(3);
  });

  it("classifies hidden bugs by category from test names", () => {
    const report = buildHiddenBugReport([
      { fullName: "TodoList [async] retries failed request", status: "passed" },
      {
        fullName: "TodoList [a11y] renders alert role on error",
        status: "failed",
        failureMessages: ["Expected role=alert to exist"],
      },
      {
        fullName: "Wizard [state] preserves name on Back",
        status: "failed",
        failureMessages: ["Name was cleared"],
      },
    ]);

    expect(report.passedTests).toBe(1);
    expect(report.totalTests).toBe(3);
    expect(report.a11y).toBe(1);
    expect(report.state).toBe(1);
    expect(report.async).toBe(0);
    expect(report.total).toBe(2);
  });

  it("computes arm summaries and markdown table", () => {
    const polyphAttempt = createTaskAttempt({
      taskId: "task-01-list",
      taskName: "TodoList",
      arm: "polyph",
      iterations: [
        {
          iteration: 1,
          command: "polyph check --strict --json",
          passed: false,
          errorCount: 1,
          warningCount: 0,
          diagnosticCodes: ["POLYPH560"],
        },
        {
          iteration: 2,
          command: "polyph check --strict --json",
          passed: true,
          errorCount: 0,
          warningCount: 0,
          diagnosticCodes: [],
        },
      ],
      hiddenBugs: buildHiddenBugReport([
        { fullName: "TodoList [async] loads", status: "passed" },
      ]),
      codeSize: { componentLoc: 45, cssLoc: 15, totalLoc: 60 },
    });

    const reactAttempt = createTaskAttempt({
      taskId: "task-01-list",
      taskName: "TodoList",
      arm: "react",
      iterations: [
        {
          iteration: 1,
          command: "tsc --noEmit",
          passed: true,
          errorCount: 0,
          warningCount: 0,
          diagnosticCodes: [],
        },
      ],
      hiddenBugs: buildHiddenBugReport([
        {
          fullName: "TodoList [a11y] alert role",
          status: "failed",
          failureMessages: ["Missing alert"],
        },
      ]),
      codeSize: { componentLoc: 60, cssLoc: 15, totalLoc: 75 },
    });

    const record = createBenchmarkRunRecord({
      version: "1.0.0",
      model: "test-model",
      notes: "unit test",
      attempts: [polyphAttempt, reactAttempt],
      timestamp: "2026-12-23T00:00:00.000Z",
    });

    expect(record.summary.polyph.firstPassCompileRate).toBe(0);
    expect(record.summary.polyph.meanIterationsToGreen).toBe(2);
    expect(record.summary.polyph.totalHiddenBugs).toBe(0);
    expect(record.summary.react.firstPassCompileRate).toBe(1);
    expect(record.summary.react.totalHiddenBugs).toBe(1);
    expect(formatSummaryMarkdown(record)).toContain("| Hidden A11y Bugs | 0 | 1 |");
  });
});
