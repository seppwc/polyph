import * as fs from "node:fs/promises";
import * as path from "node:path";
import { collectDiagnostics } from "../analysis/diagnostics";
import { createSingleFileAnalysis, type PolyphAnalyzer } from "../analysis/program";
import { DOC_BASE } from "../analysis/rules/types";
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

function toTransformDiagnostic(
  err: unknown,
  fileName: string,
): PolyphDiagnostic {
  const errObj = err as {
    message?: string;
    pos?: number;
    loc?: { line?: number; column?: number };
  };
  const start = typeof errObj?.pos === "number" ? errObj.pos : 0;
  const line =
    typeof errObj?.loc?.line === "number" && errObj.loc.line >= 1
      ? errObj.loc.line
      : 1;
  const column =
    typeof errObj?.loc?.column === "number" && errObj.loc.column >= 0
      ? errObj.loc.column + 1
      : 1;
  const message =
    err instanceof Error ? err.message : `Failed to transform ${fileName}`;

  return {
    code: "POLYPH101",
    severity: "error",
    file: fileName,
    span: {
      start,
      end: start,
      line,
      column,
    },
    message,
    why: "Babel JSX-to-DOM codegen failed while transforming this Polyph file.",
    docRef: `${DOC_BASE}#9-compiler-diagnostics-polyphxxx`,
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
