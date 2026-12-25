import packageJson from "../package.json";

export const version: string = packageJson.version;

export {
  collectDiagnostics,
  defaultDiagnosticRules,
  strictDiagnosticRules,
} from "./analysis/diagnostics";
export {
  extractStaticMetadata,
  type StaticApiMetadata,
  type StaticComponentMetadata,
  type StaticEventMetadata,
  type StaticFileMetadata,
  type StaticRouteMetadata,
  type StaticSchemaMetadata,
  type StaticStoreMetadata,
  type StaticTransitionMetadata,
} from "./analysis/introspect-ast";
export {
  clearCompilerCache,
  createAnalyzer,
  createSingleFileAnalysis,
  type AnalyzedFile,
  type PolyphAnalyzer,
  type SingleFileAnalysis,
} from "./analysis/program";
export type {
  DiagnosticContext,
  DiagnosticRule,
  DiagnosticSpec,
} from "./analysis/rules/types";
export {
  transformTsxToDom,
  type CodegenOptions,
  type CodegenResult,
} from "./codegen/transform";
export {
  checkCode,
  compileCode,
  compileFile,
  type InternalCheckOptions,
  type InternalCompileOptions,
} from "./core/compile";
export { applySafeFixes, type AppliedFixes } from "./core/apply-fixes";
export {
  DIAGNOSTIC_CATALOG,
  explainDiagnostic,
  formatDiagnosticExplanation,
  type DiagnosticExplanation,
} from "./core/diagnostic-catalog";
export { checkFile } from "./core/node-fs";
export {
  formatDiagnostic,
  formatDiagnostics,
  formatDiagnosticsJson,
  type FormatDiagnosticOptions,
} from "./core/format";
export {
  isPolyphFile,
  POLYPH_FILE_EXTENSION,
  PolyphCompileError,
  type CheckOptions,
  type CheckResult,
  type CompileOptions,
  type CompileResult,
  type PolyphDiagnostic,
  type PolyphDiagnosticCode,
  type PolyphDiagnosticFix,
  type PolyphDiagnosticFixKind,
  type PolyphDiagnosticSeverity,
  type PolyphDiagnosticSpan,
  type RawSourceMap,
} from "./core/types";
