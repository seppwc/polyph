import packageJson from "../package.json";
import { DevServerInspector } from "./adapters/dev-server-inspector";
import { DomStepper } from "./adapters/dom-stepper";
import { HappyDomEnvironment } from "./adapters/happy-dom-env";
import { MockedRuntimeFactory } from "./adapters/mocked-runtime";
import { DEFAULT_FS_PORT } from "./adapters/node-fs";
import { PackageInspector } from "./adapters/package-inspector";
import { StdioTransport } from "./adapters/stdio-transport";
import { ViteModuleLoader } from "./adapters/vite-module-loader";
import { ComponentScaffolder } from "./application/component-scaffolder";
import { PolyphDigestGenerator } from "./application/digest-generator";
import { PolyphFileCollector } from "./application/file-collector";
import {
  PolyphTestRunner,
  type RunTestsOptions,
} from "./application/polyph-test-runner";
import {
  CheckCommand,
  DigestCommand,
  ExplainCommand,
  McpCommand,
  NewCommand,
  PolyphCli,
  TestCommand,
  type CliRuntime,
} from "./commands";
import { ExpectationEvaluator } from "./domain/expectations";
import { ContractFuzzer } from "./domain/fuzzer";
import { MockPolicy } from "./domain/mock-policy";
import type { FileSystemPort } from "./domain/ports";
import type { PolyphTestReport } from "./domain/types";

const testRunner = new PolyphTestRunner({
  fs: DEFAULT_FS_PORT,
  mockPolicy: new MockPolicy(),
  mockRuntimeFactory: new MockedRuntimeFactory(),
  expectations: new ExpectationEvaluator(),
  stepper: new DomStepper(),
  fuzzer: new ContractFuzzer(),
  domEnv: new HappyDomEnvironment(),
  createLoader: (rootDir, analyzer) =>
    ViteModuleLoader.create(rootDir, analyzer),
});

const digestGenerator = new PolyphDigestGenerator({
  fs: DEFAULT_FS_PORT,
  createPackageInspector: (fs) => new PackageInspector(fs),
});

const cli = new PolyphCli(
  [
    new CheckCommand(),
    new TestCommand(testRunner),
    new DigestCommand(digestGenerator),
    new ExplainCommand(),
    new NewCommand(new ComponentScaffolder(DEFAULT_FS_PORT)),
    new McpCommand(packageJson.version, new StdioTransport(), {
      testRunner,
      digestGenerator,
      appInspector: new DevServerInspector(),
    }),
  ],
  {
    stdout: (message) => console.log(message),
    stderr: (message) => console.error(message),
    cwd: () => process.cwd(),
    fs: DEFAULT_FS_PORT,
  },
);

export function getUsageText(): string {
  return cli.getUsageText();
}

export function runCli(argv: string[], runtime?: CliRuntime): Promise<number> {
  return cli.run(argv, runtime);
}

export function runPolyphTests(
  options: RunTestsOptions = {},
): Promise<PolyphTestReport> {
  return testRunner.run(options);
}

export function collectPolyphFiles(
  targetPath: string,
  fsPort: FileSystemPort = DEFAULT_FS_PORT,
): Promise<string[]> {
  return new PolyphFileCollector(fsPort).collect(targetPath);
}
