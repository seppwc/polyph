import packageJson from "../package.json";

export const version: string = packageJson.version;

export { DomStepper } from "./adapters/dom-stepper";
export { HappyDomEnvironment } from "./adapters/happy-dom-env";
export { MockedRuntimeFactory } from "./adapters/mocked-runtime";
export { DEFAULT_FS_PORT, NodeFileSystemPort } from "./adapters/node-fs";
export {
  extractValueExportsFromDts,
  PackageInspector,
} from "./adapters/package-inspector";
export { ViteModuleLoader } from "./adapters/vite-module-loader";
export {
  ComponentScaffolder,
  FileAlreadyExistsError,
  type ScaffoldComponentOptions,
  type ScaffoldComponentResult,
} from "./application/component-scaffolder";
export {
  PolyphDigestGenerator,
  type GenerateDigestOptions,
  type PolyphDigestGeneratorDeps,
} from "./application/digest-generator";
export {
  ExampleRunner,
  type TestableComponent,
} from "./application/example-runner";
export {
  IGNORED_DIRS,
  PolyphFileCollector,
  SourceFileCollector,
} from "./application/file-collector";
export { FuzzSequenceRunnerFactory } from "./application/fuzz-sequence-runner";
export { McpServer, type McpResponse, type McpTool } from "./application/mcp-server";
export {
  ProjectChecker,
  type CheckProjectOptions,
  type ProjectCheckReport,
} from "./application/project-checker";
export {
  PolyphTestRunner,
  type PolyphTestRunnerDeps,
  type RunTestsOptions,
} from "./application/polyph-test-runner";
export {
  CheckCommand,
  DigestCommand,
  ExplainCommand,
  McpCommand,
  NewCommand,
  PolyphCli,
  TestCommand,
  TestReportFormatter,
  type CliCommand,
  type CliRuntime,
  type CommandRuntime,
} from "./commands";
export {
  collectPolyphFiles,
  getUsageText,
  runCli,
  runPolyphTests,
} from "./composition-root";
export { mergeAgentsFile } from "./domain/agent-files";
export { CONCEPT_EXAMPLES, type ConceptExample } from "./domain/authoring-guide";
export { QueryCoverageTracker } from "./domain/coverage";
export type { ExampleSuggestion } from "./domain/example-suggester";
export type { MachineCoverage } from "./domain/machine-coverage";
export {
  CHARS_PER_TOKEN_ESTIMATE,
  DigestFormatter,
  POLYPH_UI_PRIMITIVES,
  type AppApiDigest,
  type AppComponentDigest,
  type AppRouteDigest,
  type AppSchemaDigest,
  type AppStoreDigest,
  type PackageApiDigest,
  type PolyphDigest,
  type PrimitiveDigest,
} from "./domain/digest";
export {
  buildComponentScaffold,
  InvalidComponentNameError,
  parseComponentTarget,
  toPascalCase,
  type ParsedComponentTarget,
} from "./domain/scaffold";
export {
  A11yExpectationRule,
  ContextExpectationRule,
  EmittedExpectationRule,
  evaluateExpectations,
  ExpectationEvaluator,
  flattenA11yTree,
  matchesA11yNode,
  matchesAccessibleName,
  StateExpectationRule,
  validateExpectVocabulary,
  type ExpectationRule,
} from "./domain/expectations";
export {
  ContractFuzzer,
  createPrng,
  findContractViolation,
  fuzzComponentContract,
  shrinkCounterexample,
} from "./domain/fuzzer";
export {
  MockPolicy,
  MockValidationError,
  validateExampleMocks,
} from "./domain/mock-policy";
export type {
  AppInspectorPort,
  DomEnvironmentPort,
  DomStepperPort,
  FileSystemEntry,
  FileSystemPort,
  MessageTransport,
  MockedRuntimeHandle,
  MockRuntimeFactoryPort,
  PackageInspectorPort,
  PolyphModuleLoader,
} from "./domain/ports";
export type {
  FailingExpectation,
  FailingExpectationKind,
  FuzzableComponent,
  FuzzOptions,
  FuzzResult,
  FuzzStep,
  PolyphTestReport,
  PolyphTestSummary,
  SequenceOutcome,
  SequenceRunner,
  TestCaseResult,
} from "./domain/types";
