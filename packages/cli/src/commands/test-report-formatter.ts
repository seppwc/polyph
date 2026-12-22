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
    lines.push(
      `\npolyph test: ${report.summary.passed}/${report.summary.total} passed across ${report.summary.files} file(s).`,
    );
    return lines.join("\n");
  }

  formatJson(report: PolyphTestReport): string {
    return JSON.stringify(report, null, 2);
  }
}
