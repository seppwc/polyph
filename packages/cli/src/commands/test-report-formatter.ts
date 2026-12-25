import { describeTransition } from "../domain/example-suggester";
import type { PolyphTestReport } from "../domain/types";

export class TestReportFormatter {
  formatText(report: PolyphTestReport): string {
    const lines: string[] = [];
    for (const r of report.results) {
      const icon = r.status === "pass" ? "PASS" : "FAIL";
      lines.push(`[${icon}] ${r.component} :: ${r.name} (${r.durationMs}ms)`);
      if (r.status === "fail" && r.failingExpectation) {
        lines.push(`  ${r.failingExpectation.message}`);
        if (r.failingExpectation.counterexample) {
          lines.push(
            `  Counterexample: ${JSON.stringify(r.failingExpectation.counterexample)}`,
          );
        }
        if (r.eventLog && r.eventLog.length > 0) {
          lines.push(`  Event log (${r.eventLog.length} events)`);
        }
      }
    }
    if (report.suggestions) lines.push(...formatSuggestions(report));
    lines.push(
      `\npolyph test: ${report.summary.passed}/${report.summary.total} passed across ${report.summary.files} file(s).`,
    );
    return lines.join("\n");
  }

  formatJson(report: PolyphTestReport): string {
    return JSON.stringify(report, null, 2);
  }
}

function formatSuggestions({
  machineCoverage,
  suggestions = [],
}: PolyphTestReport): string[] {
  const lines: string[] = [];
  for (const coverage of machineCoverage) {
    const { component, stateCount, transitionCount } = coverage;
    const { missingStates, missingTransitions } = coverage;
    lines.push(
      `\n${component}: ${stateCount - missingStates.length}/${stateCount} states, ${transitionCount - missingTransitions.length}/${transitionCount} transitions in examples`,
    );
    if (missingTransitions.length > 0) {
      lines.push(
        `  Missing: ${missingTransitions.map(describeTransition).join(", ")}`,
      );
    }
    for (const suggestion of suggestions) {
      if (suggestion.component !== component) continue;
      lines.push(suggestion.code.replace(/^/gm, "    "));
    }
  }
  return lines;
}
