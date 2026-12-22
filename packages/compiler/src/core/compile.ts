import * as fs from "node:fs/promises";
import * as path from "node:path";
import { collectDiagnostics } from "../analysis/diagnostics";
import { createSingleFileAnalysis, type PolyphAnalyzer } from "../analysis/program";
import { transformTsxToDom } from "../codegen/transform";
import { formatDiagnostics } from "./format";
import {
  PolyphCompileError,
  type CheckOptions,
  type CheckResult,
  type CompileOptions,
  type CompileResult,
  type PolyphDiagnostic,
} from "./types";

export interface InternalCompileOptions extends CompileOptions {
  readonly analyzer?: PolyphAnalyzer;
}

export interface InternalCheckOptions extends CheckOptions {
  readonly analyzer?: PolyphAnalyzer;
}

export function checkCode(
  code: string,
  fileName: string,
  options?: InternalCheckOptions,
): CheckResult {
  const resolved = path.resolve(fileName);
  const analysis = options?.analyzer
    ? options.analyzer.analyze(resolved, code, options.tsConfigPath)
    : createSingleFileAnalysis(resolved, code, options?.tsConfigPath);

  let diagnostics: PolyphDiagnostic[] = collectDiagnostics(analysis);

  if (options?.strict) {
    diagnostics = diagnostics.map((d) =>
      d.severity === "warning" ? { ...d, severity: "error" } : d,
    );
  }

  return {
    file: resolved,
    diagnostics,
  };
}

export async function checkFile(
  fileName: string,
  options?: InternalCheckOptions,
): Promise<CheckResult> {
  const resolved = path.resolve(fileName);
  const code = await fs.readFile(resolved, "utf8");
  return checkCode(code, resolved, options);
}

export async function compileCode(
  code: string,
  fileName: string,
  options?: InternalCompileOptions,
): Promise<CompileResult> {
  const resolved = path.resolve(fileName);
  const { diagnostics } = checkCode(code, resolved, options);
  const errors = diagnostics.filter((d) => d.severity === "error");

  if (options?.failOnError !== false && errors.length > 0) {
    throw new PolyphCompileError(formatDiagnostics(errors), errors);
  }

  const { code: outputCode, map } = await transformTsxToDom(code, resolved, {
    domModuleName: options?.domModuleName,
    sourceMap: options?.sourceMap,
  });

  return {
    code: outputCode,
    map,
    diagnostics,
  };
}

export const compileFile = compileCode;
