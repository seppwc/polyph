import type * as CoreModule from "polyph";
import type {
  ExampleStep,
  MountedApp,
  QueryCachePort,
} from "polyph";
import type { PackageApiDigest } from "./digest";
import type { MockValidationError, ResolvedMocks } from "./mock-policy";

export interface FileSystemEntry {
  readonly name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}

export interface FileSystemPort {
  stat(targetPath: string): Promise<{ isFile(): boolean }>;
  readdir(targetPath: string): Promise<ReadonlyArray<FileSystemEntry>>;
  readFile(filePath: string): Promise<string>;
  writeFile(filePath: string, content: string): Promise<void>;
  mkdir(dirPath: string, options?: { recursive?: boolean }): Promise<void>;
}

export interface PolyphModuleLoader {
  readonly core: typeof CoreModule;
  loadModule(filePath: string): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

export interface PackageInspectorPort {
  inspect(rootDir: string): Promise<PackageApiDigest[]>;
}

export interface MockedRuntimeHandle {
  readonly queryCache: QueryCachePort;
  getSchemaErrors(): ReadonlyArray<MockValidationError>;
  restore(): void;
}

export interface DomEnvironmentPort {
  acquire(): () => void;
}

export interface DomStepperPort {
  execute(
    app: MountedApp,
    step: ExampleStep,
    coreMod: typeof CoreModule,
  ): Promise<void>;
}

export interface MockRuntimeFactoryPort {
  create(mocks: ResolvedMocks, coreMod: typeof CoreModule): MockedRuntimeHandle;
}

/** Reads a running app, as JSON. */
export interface AppInspectorPort {
  inspect(serverUrl: string): Promise<string>;
}

/** Carries messages between the MCP server and its client. */
export interface MessageTransport {
  receive(): AsyncIterable<string>;
  send(message: string): void;
}
