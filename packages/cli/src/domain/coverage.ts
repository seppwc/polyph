import type { AppSnapshot, QueryStatus } from "polyph";
import type { TestCaseResult } from "./types";

const REQUIRED_QUERY_STATUSES: ReadonlyArray<QueryStatus> = [
  "loading",
  "error",
  "ready",
];

export class QueryCoverageTracker {
  private readonly observedByEndpoint = new Map<string, Set<QueryStatus>>();

  record(snap: AppSnapshot): void {
    for (const entry of Object.values(snap.query)) {
      let set = this.observedByEndpoint.get(entry.endpoint);
      if (!set) {
        set = new Set<QueryStatus>();
        this.observedByEndpoint.set(entry.endpoint, set);
      }
      set.add(entry.status);
    }
  }

  evaluate(
    file: string,
    componentName: string,
    exampleCount: number,
    strictCoverageDiags: ReadonlyArray<{ readonly message: string }>,
  ): TestCaseResult[] {
    const results: TestCaseResult[] = [];

    if (this.observedByEndpoint.size > 0) {
      for (const [endpointId, statuses] of this.observedByEndpoint.entries()) {
        const missing = REQUIRED_QUERY_STATUSES.filter(
          (s) => !statuses.has(s),
        );
        if (missing.length > 0) {
          results.push({
            file,
            component: componentName,
            kind: "coverage",
            name: `query-status coverage (${endpointId})`,
            status: "fail",
            failingExpectation: {
              kind: "diagnostics",
              code: "POLYPH540",
              message: `Component "${componentName}" examples did not cover query statuses [${missing.join(", ")}] for endpoint "${endpointId}".`,
              expected: REQUIRED_QUERY_STATUSES,
              actual: Array.from(statuses).sort(),
            },
            durationMs: 0,
          });
        }
      }
      return results;
    }

    const firstDiag = strictCoverageDiags[0];
    if (firstDiag && exampleCount === 0) {
      results.push({
        file,
        component: componentName,
        kind: "coverage",
        name: "query-status coverage",
        status: "fail",
        failingExpectation: {
          kind: "diagnostics",
          code: "POLYPH540",
          message: firstDiag.message,
          expected: REQUIRED_QUERY_STATUSES,
          actual: [],
        },
        durationMs: 0,
      });
    }

    return results;
  }
}
