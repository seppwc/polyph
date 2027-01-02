import * as path from "node:path";
import {
  collectDiagnostics,
  defaultDiagnosticRules,
  strictDiagnosticRules,
} from "../analysis/diagnostics";
import { createSingleFileAnalysis, type PolyphAnalyzer } from "../analysis/program";
import { toTransformDiagnostic } from "../codegen/errors";
import { transformTsxToDom } from "../codegen/transform";
import { formatDiagnostics } from "./format";
import {
  PolyphCompileError,
  type CheckOptions,
  type CheckResult,
  type CompileOptions,
  type CompileResult,
  type PolyphDiagnostic,
  type PolyphDiagnosticCode,
} from "./types";

export interface InternalCompileOptions extends CompileOptions {
  readonly analyzer?: PolyphAnalyzer;
}

export interface InternalCheckOptions extends CheckOptions {
  readonly analyzer?: PolyphAnalyzer;
}

/** Deprecated code still works, so these stay warnings even with `strict`. */
const DEPRECATION_CODES: ReadonlySet<PolyphDiagnosticCode> = new Set([
  "POLYPH520",
]);

export function checkCode(
  code: string,
  fileName: string,
  options?: InternalCheckOptions,
): CheckResult {
  const resolved = path.resolve(fileName);
  const analysis = options?.analyzer
    ? options.analyzer.analyze(resolved, code, options.tsConfigPath)
    : createSingleFileAnalysis(resolved, code, options?.tsConfigPath);

  let diagnostics: PolyphDiagnostic[] = collectDiagnostics(
    analysis,
    options?.strict ? strictDiagnosticRules : defaultDiagnosticRules,
  );

  if (options?.strict) {
    diagnostics = diagnostics.map((d) =>
      d.severity === "warning" && !DEPRECATION_CODES.has(d.code)
        ? { ...d, severity: "error" }
        : d,
    );
  }

  return {
    file: resolved,
    diagnostics,
  };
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
    throw new PolyphCompileError(
      formatDiagnostics(errors, { sourceByFile: { [resolved]: code } }),
      errors,
    );
  }

  let outputCode: string;
  let map: CompileResult["map"];
  try {
    const transformed = await transformTsxToDom(code, resolved, {
      domModuleName: options?.domModuleName,
      sourceMap: options?.sourceMap,
      removeExamples: options?.removeExamples,
    });
    outputCode = transformed.code;
    map = transformed.map;
  } catch (err) {
    const diag = toTransformDiagnostic(err, resolved);
    const allErrors = [...errors, diag];
    throw new PolyphCompileError(
      formatDiagnostics(allErrors, { sourceByFile: { [resolved]: code } }),
      allErrors,
    );
  }

  return {
    code: outputCode,
    map,
    diagnostics,
  };
}

export const compileFile = compileCode;
