import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildHiddenBugReport,
  createBenchmarkRunRecord,
  createTaskAttempt,
  formatSummaryMarkdown,
  measureCodeSize,
  writeBenchmarkRecord,
} from "./recorder";
import type {
  BenchmarkArm,
  IterationTrace,
  TaskAttemptMetrics,
} from "./types";

interface VitestAssertionResult {
  readonly title: string;
  readonly fullName: string;
  readonly status: "passed" | "failed" | "skipped" | "pending";
  readonly failureMessages?: ReadonlyArray<string>;
}

interface VitestJsonReport {
  readonly testResults: ReadonlyArray<{
    readonly assertionResults: ReadonlyArray<VitestAssertionResult>;
  }>;
}

interface TaskMeta {
  readonly taskId: string;
  readonly taskName: string;
  readonly polyphComponent: string;
  readonly polyphCss: string;
  readonly reactComponent: string;
  readonly reactCss: string;
}

const TASKS: ReadonlyArray<TaskMeta> = [
  {
    taskId: "task-01-list",
    taskName: "TodoList",
    polyphComponent: "task-01-list/TodoList.polyph.tsx",
    polyphCss: "task-01-list/TodoList.module.css",
    reactComponent: "task-01-list/TodoList.tsx",
    reactCss: "task-01-list/TodoList.module.css",
  },
  {
    taskId: "task-02-detail",
    taskName: "TodoDetail",
    polyphComponent: "task-02-detail/TodoDetail.polyph.tsx",
    polyphCss: "task-02-detail/TodoDetail.module.css",
    reactComponent: "task-02-detail/TodoDetail.tsx",
    reactCss: "task-02-detail/TodoDetail.module.css",
  },
  {
    taskId: "task-03-prefilled-edit",
    taskName: "EditTodoForm",
    polyphComponent: "task-03-prefilled-edit/EditTodoForm.polyph.tsx",
    polyphCss: "task-03-prefilled-edit/EditTodoForm.module.css",
    reactComponent: "task-03-prefilled-edit/EditTodoForm.tsx",
    reactCss: "task-03-prefilled-edit/EditTodoForm.module.css",
  },
  {
    taskId: "task-04-optimistic-delete",
    taskName: "TodoDeleteList",
    polyphComponent: "task-04-optimistic-delete/TodoDeleteList.polyph.tsx",
    polyphCss: "task-04-optimistic-delete/TodoDeleteList.module.css",
    reactComponent: "task-04-optimistic-delete/TodoDeleteList.tsx",
    reactCss: "task-04-optimistic-delete/TodoDeleteList.module.css",
  },
  {
    taskId: "task-05-wizard",
    taskName: "OnboardingWizard",
    polyphComponent: "task-05-wizard/OnboardingWizard.polyph.tsx",
    polyphCss: "task-05-wizard/OnboardingWizard.module.css",
    reactComponent: "task-05-wizard/OnboardingWizard.tsx",
    reactCss: "task-05-wizard/OnboardingWizard.module.css",
  },
  {
    taskId: "task-06-guarded-route",
    taskName: "GuardedApp",
    polyphComponent: "task-06-guarded-route/GuardedApp.polyph.tsx",
    polyphCss: "task-06-guarded-route/GuardedApp.module.css",
    reactComponent: "task-06-guarded-route/GuardedApp.tsx",
    reactCss: "task-06-guarded-route/GuardedApp.module.css",
  },
  {
    taskId: "task-07-search-filter",
    taskName: "SearchableList",
    polyphComponent: "task-07-search-filter/SearchableList.polyph.tsx",
    polyphCss: "task-07-search-filter/SearchableList.module.css",
    reactComponent: "task-07-search-filter/SearchableList.tsx",
    reactCss: "task-07-search-filter/SearchableList.module.css",
  },
];

// Recorded build-loop iterations from the controlled authoring runs
const POLYPH_ITERATIONS: Record<string, ReadonlyArray<IterationTrace>> = {
  "task-01-list": [
    { iteration: 1, command: "polyph check --strict --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    { iteration: 1, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["TypeError:t.literal"] },
    { iteration: 2, command: "polyph test --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    { iteration: 3, command: "tsc --noEmit", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
  ],
  "task-02-detail": [
    { iteration: 1, command: "polyph check --strict --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    { iteration: 1, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["TypeError:t.literal"] },
    { iteration: 2, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["a11y"] },
    { iteration: 3, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["a11y"] },
    { iteration: 4, command: "polyph test --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
  ],
  "task-03-prefilled-edit": [
    { iteration: 1, command: "polyph check --strict --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    { iteration: 1, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["TypeError:t.literal"] },
    { iteration: 2, command: "polyph test --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    { iteration: 3, command: "tsc --noEmit", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
  ],
  "task-04-optimistic-delete": [
    { iteration: 1, command: "polyph check --strict --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    { iteration: 1, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["TypeError:t.literal"] },
    { iteration: 2, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["a11y"] },
    { iteration: 3, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["a11y"] },
    { iteration: 4, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["a11y"] },
    { iteration: 5, command: "polyph test --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
  ],
  "task-05-wizard": [
    { iteration: 1, command: "polyph check --strict --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    { iteration: 1, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["TypeError:t.literal"] },
    { iteration: 2, command: "polyph test --json", passed: false, errorCount: 3, warningCount: 0, diagnosticCodes: ["runtime"] },
    { iteration: 3, command: "polyph test --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
  ],
  "task-06-guarded-route": [
    { iteration: 1, command: "polyph check --strict --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    { iteration: 1, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["TypeError:t.literal"] },
    { iteration: 2, command: "polyph test --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    { iteration: 3, command: "tsc --noEmit", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
  ],
  "task-07-search-filter": [
    { iteration: 1, command: "polyph check --strict --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    { iteration: 1, command: "polyph test --json", passed: false, errorCount: 1, warningCount: 0, diagnosticCodes: ["TypeError:t.literal"] },
    { iteration: 2, command: "polyph test --json", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    { iteration: 3, command: "tsc --noEmit", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
  ],
};

const REACT_ITERATIONS: Record<string, ReadonlyArray<IterationTrace>> = Object.fromEntries(
  TASKS.map((t) => [
    t.taskId,
    [
      { iteration: 1, command: "tsc --noEmit", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
      { iteration: 2, command: "vite build", passed: true, errorCount: 0, warningCount: 0, diagnosticCodes: [] },
    ],
  ]),
);

function loadAssertionsByTask(
  reportPath: string,
): Map<string, VitestAssertionResult[]> {
  const raw = fs.readFileSync(reportPath, "utf8");
  const parsed = JSON.parse(raw) as VitestJsonReport;
  const byTask = new Map<string, VitestAssertionResult[]>();

  for (const suite of parsed.testResults) {
    for (const assertion of suite.assertionResults) {
      const taskId = assertion.title.split(":")[0]?.trim() ?? "unknown";
      const list = byTask.get(taskId) ?? [];
      list.push(assertion);
      byTask.set(taskId, list);
    }
  }
  return byTask;
}

function buildArmAttempts(
  arm: BenchmarkArm,
  rootDir: string,
  assertionsByTask: Map<string, VitestAssertionResult[]>,
  iterationsByTask: Record<string, ReadonlyArray<IterationTrace>>,
): TaskAttemptMetrics[] {
  const tasksBase = path.join(rootDir, "workspaces", arm, "src", "tasks");
  return TASKS.map((meta) => {
    const compFile =
      arm === "polyph" ? meta.polyphComponent : meta.reactComponent;
    const cssFile = arm === "polyph" ? meta.polyphCss : meta.reactCss;
    const codeSize = measureCodeSize(
      path.join(tasksBase, compFile),
      path.join(tasksBase, cssFile),
    );
    const hiddenBugs = buildHiddenBugReport(
      assertionsByTask.get(meta.taskId) ?? [],
    );

    return createTaskAttempt({
      taskId: meta.taskId,
      taskName: meta.taskName,
      arm,
      iterations: iterationsByTask[meta.taskId] ?? [],
      hiddenBugs,
      codeSize,
    });
  });
}

function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const benchRoot = path.resolve(here, "..");
  const resultsDir = path.join(benchRoot, "results");

  const polyphAssertions = loadAssertionsByTask(
    path.join(resultsDir, "polyph-eval.json"),
  );
  const reactAssertions = loadAssertionsByTask(
    path.join(resultsDir, "react-eval.json"),
  );

  const attempts = [
    ...buildArmAttempts("polyph", benchRoot, polyphAssertions, POLYPH_ITERATIONS),
    ...buildArmAttempts("react", benchRoot, reactAssertions, REACT_ITERATIONS),
  ];

  const record = createBenchmarkRunRecord({
    version: "1.0.0",
    model: "gemini-4-hydrogen (controlled subagent arms)",
    notes:
      "7 standardized UI tasks with CSS Modules. Polyph arm used polyph digest + polyph check --strict --json + polyph test --json + tsc; React arm used React 18 + TanStack Query v5 + XState v5 + tsc + vite build.",
    attempts,
  });

  const outFile = path.join(resultsDir, "benchmark-v1.json");
  writeBenchmarkRecord(record, outFile);

  console.log("Wrote benchmark record to", outFile);
  console.log("");
  console.log(formatSummaryMarkdown(record));
  console.log("");
  for (const a of record.attempts) {
    console.log(
      `[${a.arm.padEnd(6)}] ${a.taskId.padEnd(26)} | 1st-pass: ${a.firstPassCompile ? "yes" : "no "} | iters: ${a.iterationsToGreen} | hiddenBugs: ${a.hiddenBugs.total} (${a.hiddenBugs.passedTests}/${a.hiddenBugs.totalTests}) | LOC: ${a.codeSize.totalLoc} (${a.codeSize.componentLoc}+${a.codeSize.cssLoc})`,
    );
  }
}

main();
