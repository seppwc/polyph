import {
  applySafeFixes,
  checkCode,
  createAnalyzer,
  type PolyphDiagnostic,
} from "@polyph/compiler";
import type { FileSystemPort } from "../domain/ports";
import { PolyphFileCollector } from "./file-collector";

/** Enough for fixes that only become possible, or visible, after another. */
const MAX_FIX_PASSES = 10;

export interface CheckProjectOptions {
  readonly paths: ReadonlyArray<string>;
  readonly strict?: boolean;
  /** Writes the fixes marked `safe` to the files. */
  readonly fix?: boolean;
}

export interface ProjectCheckReport {
  readonly fileCount: number;
  readonly fixedCount: number;
  readonly diagnostics: ReadonlyArray<PolyphDiagnostic>;
  readonly sourceByFile: Readonly<Record<string, string>>;
}

export class ProjectChecker {
  constructor(private readonly fs: FileSystemPort) {}

  async check({
    paths,
    strict = false,
    fix = false,
  }: CheckProjectOptions): Promise<ProjectCheckReport> {
    const files = await new PolyphFileCollector(this.fs).collectMany(paths);
    const sources = await Promise.all(
      files.map(async (fileName) => ({
        fileName,
        code: await this.fs.readFile(fileName),
      })),
    );
    const analyzer = createAnalyzer();
    analyzer.preload(sources);

    const diagnostics: PolyphDiagnostic[] = [];
    const sourceByFile: Record<string, string> = {};
    let fixedCount = 0;
    for (const source of sources) {
      let { code } = source;
      let result = checkCode(code, source.fileName, { strict, analyzer });
      for (let pass = 0; fix && pass < MAX_FIX_PASSES; pass += 1) {
        const fixes = applySafeFixes(code, result.diagnostics);
        if (fixes.appliedCount === 0) break;
        code = fixes.code;
        fixedCount += fixes.appliedCount;
        result = checkCode(code, source.fileName, { strict, analyzer });
      }
      if (code !== source.code) await this.fs.writeFile(source.fileName, code);
      if (result.diagnostics.length > 0) {
        sourceByFile[result.file] = code;
        diagnostics.push(...result.diagnostics);
      }
    }
    return { fileCount: files.length, fixedCount, diagnostics, sourceByFile };
  }
}
