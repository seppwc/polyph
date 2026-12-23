import * as fs from "node:fs";
import * as path from "node:path";
import type {
  ArmAggregateSummary,
  BenchmarkArm,
  BenchmarkRunRecord,
  BugCategory,
  CodeSizeMetrics,
  HiddenBugEntry,
  HiddenBugReport,
  IterationTrace,
  TaskAttemptMetrics,
} from "./types";

const BASE_REVIEW_SECONDS = 30;
const SECONDS_PER_LOC = 1.2;
const SECONDS_PER_HIDDEN_BUG = 120;

export function countNonEmptyLines(source: string): number {
  if (!source.trim()) return 0;
  return source
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0).length;
}

export function measureCodeSize(
  componentPath: string,
  cssPath?: string,
): CodeSizeMetrics {
  const componentSrc = fs.existsSync(componentPath)
    ? fs.readFileSync(componentPath, "utf8")
    : "";
  const cssSrc =
    cssPath && fs.existsSync(cssPath) ? fs.readFileSync(cssPath, "utf8") : "";

  const componentLoc = countNonEmptyLines(componentSrc);
  const cssLoc = countNonEmptyLines(cssSrc);

  return {
    componentLoc,
    cssLoc,
    totalLoc: componentLoc + cssLoc,
  };
}

export function estimateReviewSeconds(
  codeSize: CodeSizeMetrics,
  hiddenBugsTotal: number,
): number {
  const raw =
    BASE_REVIEW_SECONDS +
    codeSize.componentLoc * SECONDS_PER_LOC +
    hiddenBugsTotal * SECONDS_PER_HIDDEN_BUG;
  return Math.round(raw);
}

export function classifyTestCategory(testName: string): BugCategory {
  const lower = testName.toLowerCase();
  if (lower.includes("[a11y]") || lower.includes("a11y")) return "a11y";
  if (lower.includes("[async]") || lower.includes("async")) return "async";
  return "state";
}

export function buildHiddenBugReport(
  testResults: ReadonlyArray<{
    readonly fullName: string;
    readonly status: "passed" | "failed" | "skipped" | "pending";
    readonly failureMessages?: ReadonlyArray<string>;
  }>,
): HiddenBugReport {
  let asyncBugs = 0;
  let stateBugs = 0;
  let a11yBugs = 0;
  let passedTests = 0;
  const details: HiddenBugEntry[] = [];

  for (const test of testResults) {
    if (test.status === "passed") {
      passedTests += 1;
      continue;
    }
    if (test.status === "failed") {
      const category = classifyTestCategory(test.fullName);
      if (category === "async") asyncBugs += 1;
      else if (category === "a11y") a11yBugs += 1;
      else stateBugs += 1;

      details.push({
        testName: test.fullName,
        category,
        message: (test.failureMessages?.[0] ?? "Assertion failed")
          .split("\n")[0]
          .slice(0, 200),
      });
    }
  }

  return {
    async: asyncBugs,
    state: stateBugs,
    a11y: a11yBugs,
    total: asyncBugs + stateBugs + a11yBugs,
    passedTests,
    totalTests: testResults.length,
    details,
  };
}

export function createTaskAttempt(input: {
  readonly taskId: string;
  readonly taskName: string;
  readonly arm: BenchmarkArm;
  readonly iterations: ReadonlyArray<IterationTrace>;
  readonly hiddenBugs: HiddenBugReport;
  readonly codeSize: CodeSizeMetrics;
}): TaskAttemptMetrics {
  const byIteration = new Map<number, IterationTrace[]>();
  for (const trace of input.iterations) {
    const list = byIteration.get(trace.iteration) ?? [];
    list.push(trace);
    byIteration.set(trace.iteration, list);
  }

  const orderedIterations = Array.from(byIteration.entries()).sort(
    ([a], [b]) => a - b,
  );

  const firstGroup = orderedIterations[0]?.[1] ?? [];
  const firstCompileTrace = firstGroup[0];
  const firstPassCompile = Boolean(
    firstCompileTrace &&
      firstCompileTrace.errorCount === 0 &&
      firstCompileTrace.passed,
  );

  const greenEntry = orderedIterations.find(([, traces]) =>
    traces.every((t) => t.passed),
  );
  const greenInLocalLoop = greenEntry !== undefined;
  const iterationsToGreen = greenInLocalLoop
    ? greenEntry[0]
    : (orderedIterations[orderedIterations.length - 1]?.[0] ?? 0);

  const diagnosticSet = new Set<string>();
  for (const it of input.iterations) {
    for (const code of it.diagnosticCodes) {
      diagnosticSet.add(code);
    }
  }

  return {
    taskId: input.taskId,
    taskName: input.taskName,
    arm: input.arm,
    firstPassCompile,
    iterationsToGreen,
    greenInLocalLoop,
    iterations: input.iterations,
    allDiagnosticsSeen: Array.from(diagnosticSet),
    hiddenBugs: input.hiddenBugs,
    codeSize: input.codeSize,
    estimatedReviewSeconds: estimateReviewSeconds(
      input.codeSize,
      input.hiddenBugs.total,
    ),
  };
}

export function summarizeArm(
  arm: BenchmarkArm,
  attempts: ReadonlyArray<TaskAttemptMetrics>,
): ArmAggregateSummary {
  const filtered = attempts.filter((a) => a.arm === arm);
  const count = filtered.length;
  if (count === 0) {
    return {
      arm,
      tasksCount: 0,
      firstPassCompileRate: 0,
      meanIterationsToGreen: 0,
      greenInLocalLoopRate: 0,
      totalHiddenBugs: 0,
      hiddenBugsByCategory: { async: 0, state: 0, a11y: 0 },
      adversarialPassRate: 0,
      meanTotalLoc: 0,
      meanEstimatedReviewSeconds: 0,
    };
  }

  const firstPassCount = filtered.filter((a) => a.firstPassCompile).length;
  const greenCount = filtered.filter((a) => a.greenInLocalLoop).length;
  const totalIterations = filtered.reduce(
    (sum, a) => sum + a.iterationsToGreen,
    0,
  );
  const asyncBugs = filtered.reduce((sum, a) => sum + a.hiddenBugs.async, 0);
  const stateBugs = filtered.reduce((sum, a) => sum + a.hiddenBugs.state, 0);
  const a11yBugs = filtered.reduce((sum, a) => sum + a.hiddenBugs.a11y, 0);
  const passedEval = filtered.reduce(
    (sum, a) => sum + a.hiddenBugs.passedTests,
    0,
  );
  const totalEval = filtered.reduce(
    (sum, a) => sum + a.hiddenBugs.totalTests,
    0,
  );
  const totalLoc = filtered.reduce((sum, a) => sum + a.codeSize.totalLoc, 0);
  const totalReview = filtered.reduce(
    (sum, a) => sum + a.estimatedReviewSeconds,
    0,
  );

  return {
    arm,
    tasksCount: count,
    firstPassCompileRate: Number((firstPassCount / count).toFixed(3)),
    meanIterationsToGreen: Number((totalIterations / count).toFixed(2)),
    greenInLocalLoopRate: Number((greenCount / count).toFixed(3)),
    totalHiddenBugs: asyncBugs + stateBugs + a11yBugs,
    hiddenBugsByCategory: {
      async: asyncBugs,
      state: stateBugs,
      a11y: a11yBugs,
    },
    adversarialPassRate:
      totalEval > 0 ? Number((passedEval / totalEval).toFixed(3)) : 0,
    meanTotalLoc: Number((totalLoc / count).toFixed(1)),
    meanEstimatedReviewSeconds: Math.round(totalReview / count),
  };
}

export function createBenchmarkRunRecord(input: {
  readonly version: string;
  readonly model: string;
  readonly notes: string;
  readonly attempts: ReadonlyArray<TaskAttemptMetrics>;
  readonly timestamp?: string;
}): BenchmarkRunRecord {
  return {
    version: input.version,
    timestamp: input.timestamp ?? new Date().toISOString(),
    model: input.model,
    notes: input.notes,
    attempts: input.attempts,
    summary: {
      polyph: summarizeArm("polyph", input.attempts),
      react: summarizeArm("react", input.attempts),
    },
  };
}

export function writeBenchmarkRecord(
  record: BenchmarkRunRecord,
  outFile: string,
): void {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}

export function formatSummaryMarkdown(record: BenchmarkRunRecord): string {
  const { polyph, react } = record.summary;
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

  const lines: string[] = [
    "| Metric | Polyph (CLI Loop) | React + TanStack Query + XState |",
    "| --- | --- | --- |",
    `| Tasks Evaluated | ${polyph.tasksCount} | ${react.tasksCount} |`,
    `| First-Pass Compile Rate | ${pct(polyph.firstPassCompileRate)} | ${pct(react.firstPassCompileRate)} |`,
    `| Mean Iterations to Green | ${polyph.meanIterationsToGreen} | ${react.meanIterationsToGreen} |`,
    `| Local Loop Green Rate | ${pct(polyph.greenInLocalLoopRate)} | ${pct(react.greenInLocalLoopRate)} |`,
    `| Adversarial Suite Pass Rate | ${pct(polyph.adversarialPassRate)} | ${pct(react.adversarialPassRate)} |`,
    `| Hidden Bugs (Total) | ${polyph.totalHiddenBugs} | ${react.totalHiddenBugs} |`,
    `| Hidden Async Bugs | ${polyph.hiddenBugsByCategory.async} | ${react.hiddenBugsByCategory.async} |`,
    `| Hidden State Bugs | ${polyph.hiddenBugsByCategory.state} | ${react.hiddenBugsByCategory.state} |`,
    `| Hidden A11y Bugs | ${polyph.hiddenBugsByCategory.a11y} | ${react.hiddenBugsByCategory.a11y} |`,
    `| Mean Total LOC (TSX + CSS) | ${polyph.meanTotalLoc} | ${react.meanTotalLoc} |`,
    `| Mean Est. Review Time (s) | ${polyph.meanEstimatedReviewSeconds}s | ${react.meanEstimatedReviewSeconds}s |`,
  ];

  return lines.join("\n");
}
