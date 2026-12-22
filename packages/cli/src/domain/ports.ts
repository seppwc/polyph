import type * as CoreModule from "polyph";
import type {
  ExampleMocks,
  ExampleStep,
  MountedApp,
  QueryCachePort,
} from "polyph";
import type { MockValidationError } from "./mock-policy";

export interface FileSystemEntry {
  readonly name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}

export interface FileSystemPort {
  stat(targetPath: string): Promise<{ isFile(): boolean }>;
  readdir(targetPath: string): Promise<ReadonlyArray<FileSystemEntry>>;
  readFile(filePath: string): Promise<string>;
}

export interface PolyphModuleLoader {
  readonly core: typeof CoreModule;
  loadModule(filePath: string): Promise<Record<string, unknown>>;
  close(): Promise<void>;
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
  execute(app: MountedApp, step: ExampleStep): Promise<void>;
}

export interface MockRuntimeFactoryPort {
  create(mocks: ExampleMocks, coreMod: typeof CoreModule): MockedRuntimeHandle;
}
