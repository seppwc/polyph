export type BenchmarkArm = "polyph" | "react";

export type BugCategory = "async" | "state" | "a11y";

export interface IterationTrace {
  readonly iteration: number;
  readonly command: string;
  readonly passed: boolean;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly diagnosticCodes: ReadonlyArray<string>;
}

export interface HiddenBugEntry {
  readonly testName: string;
  readonly category: BugCategory;
  readonly message: string;
}

export interface HiddenBugReport {
  readonly async: number;
  readonly state: number;
  readonly a11y: number;
  readonly total: number;
  readonly passedTests: number;
  readonly totalTests: number;
  readonly details: ReadonlyArray<HiddenBugEntry>;
}

export interface CodeSizeMetrics {
  readonly componentLoc: number;
  readonly cssLoc: number;
  readonly totalLoc: number;
}

export interface TaskAttemptMetrics {
  readonly taskId: string;
  readonly taskName: string;
  readonly arm: BenchmarkArm;
  readonly firstPassCompile: boolean;
  readonly iterationsToGreen: number;
  readonly greenInLocalLoop: boolean;
  readonly iterations: ReadonlyArray<IterationTrace>;
  readonly allDiagnosticsSeen: ReadonlyArray<string>;
  readonly hiddenBugs: HiddenBugReport;
  readonly codeSize: CodeSizeMetrics;
  readonly estimatedReviewSeconds: number;
}

export interface ArmAggregateSummary {
  readonly arm: BenchmarkArm;
  readonly tasksCount: number;
  readonly firstPassCompileRate: number;
  readonly meanIterationsToGreen: number;
  readonly greenInLocalLoopRate: number;
  readonly totalHiddenBugs: number;
  readonly hiddenBugsByCategory: {
    readonly async: number;
    readonly state: number;
    readonly a11y: number;
  };
  readonly adversarialPassRate: number;
  readonly meanTotalLoc: number;
  readonly meanEstimatedReviewSeconds: number;
}

export interface BenchmarkRunRecord {
  readonly version: string;
  readonly timestamp: string;
  readonly model: string;
  readonly notes: string;
  readonly attempts: ReadonlyArray<TaskAttemptMetrics>;
  readonly summary: {
    readonly polyph: ArmAggregateSummary;
    readonly react: ArmAggregateSummary;
  };
}
