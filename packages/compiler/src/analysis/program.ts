import * as path from "node:path";
import * as ts from "typescript";

export interface SingleFileAnalysis {
  readonly program: ts.Program;
  readonly sourceFile: ts.SourceFile;
  readonly typeChecker: ts.TypeChecker;
}

export interface AnalyzedFile {
  readonly fileName: string;
  readonly code: string;
}

export interface PolyphAnalyzer {
  /**
   * Loads files into one shared program, so analyzing each of them is cheap.
   * For one-off runs: call it again if the files, or anything they import, change.
   */
  preload(files: ReadonlyArray<AnalyzedFile>, tsConfigPath?: string): void;
  analyze(
    fileName: string,
    code: string,
    tsConfigPath?: string,
  ): SingleFileAnalysis;
  clearCache(): void;
}

const DEFAULT_COMPILER_OPTIONS: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.Preserve,
  strict: true,
  skipLibCheck: true,
  noEmit: true,
  esModuleInterop: true,
  allowImportingTsExtensions: true,
};

function isCacheableDeclarationFile(filePath: string): boolean {
  return (
    filePath.endsWith(".d.ts") ||
    filePath.endsWith(".d.mts") ||
    filePath.endsWith(".d.cts")
  );
}

interface CachedSource {
  readonly sourceFile: ts.SourceFile;
  readonly modifiedAt: number | undefined;
}

/**
 * Analyzes files that share compiler options. Parsed files are reused until
 * they change on disk, and preloaded files share one program.
 */
class ProjectAnalyzer {
  private readonly sources = new Map<string, CachedSource>();
  private readonly baseHost: ts.CompilerHost;
  private preloaded: ts.Program | undefined;

  constructor(private readonly options: ts.CompilerOptions) {
    this.baseHost = ts.createCompilerHost(options, true);
  }

  preload(files: ReadonlyMap<string, string>): void {
    this.preloaded = this.createProgram(files);
  }

  analyze(filePath: string, code: string): SingleFileAnalysis {
    const program =
      this.preloaded?.getSourceFile(filePath)?.text === code
        ? this.preloaded
        : this.createProgram(new Map([[filePath, code]]));
    const sourceFile = program.getSourceFile(filePath);
    if (!sourceFile) {
      throw new Error(`TypeScript did not load "${filePath}" for analysis.`);
    }
    return {
      program,
      sourceFile,
      typeChecker: program.getTypeChecker(),
    };
  }

  private createProgram(files: ReadonlyMap<string, string>): ts.Program {
    const givenSources = new Map(
      Array.from(files, ([filePath, code]) => [
        filePath,
        ts.createSourceFile(
          filePath,
          code,
          this.options.target ?? ts.ScriptTarget.ES2022,
          true,
          ts.ScriptKind.TSX,
        ),
      ]),
    );
    const { baseHost } = this;
    const host: ts.CompilerHost = {
      ...baseHost,
      fileExists: (filePath) =>
        files.has(path.resolve(filePath)) || baseHost.fileExists(filePath),
      readFile: (filePath) =>
        files.get(path.resolve(filePath)) ?? baseHost.readFile(filePath),
      getSourceFile: (filePath, languageVersion, onError) =>
        givenSources.get(path.resolve(filePath)) ??
        this.loadSource(filePath, languageVersion, onError),
    };
    return ts.createProgram(Array.from(files.keys()), this.options, host);
  }

  private loadSource(
    filePath: string,
    languageVersion: ts.ScriptTarget | ts.CreateSourceFileOptions,
    onError?: (message: string) => void,
  ): ts.SourceFile | undefined {
    const resolved = path.resolve(filePath);
    const modifiedAt = isCacheableDeclarationFile(resolved)
      ? undefined
      : getModifiedAt(resolved);
    const cached = this.sources.get(resolved);
    if (cached && cached.modifiedAt === modifiedAt) {
      return cached.sourceFile;
    }
    const sourceFile = this.baseHost.getSourceFile(
      filePath,
      languageVersion,
      onError,
    );
    if (sourceFile) {
      this.sources.set(resolved, { sourceFile, modifiedAt });
    }
    return sourceFile;
  }
}

function getModifiedAt(filePath: string): number | undefined {
  return ts.sys.getModifiedTime?.(filePath)?.getTime();
}

export function createAnalyzer(): PolyphAnalyzer {
  // Scope the caches to each analyzer instance (e.g. one per Vite server).
  const projectsByConfig = new Map<string, ProjectAnalyzer>();

  function getProject(
    fileName: string,
    tsConfigPath?: string,
  ): ProjectAnalyzer {
    const configPath =
      tsConfigPath ??
      ts.findConfigFile(
        path.dirname(fileName),
        ts.sys.fileExists,
        "tsconfig.json",
      );
    const key = configPath ?? "";
    let project = projectsByConfig.get(key);
    if (!project) {
      project = new ProjectAnalyzer(loadCompilerOptions(configPath));
      projectsByConfig.set(key, project);
    }
    return project;
  }

  return {
    preload(files, tsConfigPath) {
      const filesByProject = new Map<ProjectAnalyzer, Map<string, string>>();
      for (const { fileName, code } of files) {
        const filePath = path.resolve(fileName);
        const project = getProject(filePath, tsConfigPath);
        const projectFiles = filesByProject.get(project) ?? new Map();
        projectFiles.set(filePath, code);
        filesByProject.set(project, projectFiles);
      }
      for (const [project, projectFiles] of filesByProject) {
        project.preload(projectFiles);
      }
    },
    analyze(fileName, code, tsConfigPath) {
      const filePath = path.resolve(fileName);
      return getProject(filePath, tsConfigPath).analyze(filePath, code);
    },
    clearCache() {
      projectsByConfig.clear();
    },
  };
}

function loadCompilerOptions(configPath: string | undefined): ts.CompilerOptions {
  if (!configPath) {
    return DEFAULT_COMPILER_OPTIONS;
  }
  const readResult = ts.readConfigFile(configPath, ts.sys.readFile);
  if (readResult.error) {
    return DEFAULT_COMPILER_OPTIONS;
  }
  const parsed = ts.parseJsonConfigFileContent(
    readResult.config,
    ts.sys,
    path.dirname(configPath),
  );
  return {
    ...DEFAULT_COMPILER_OPTIONS,
    ...parsed.options,
    jsx: ts.JsxEmit.Preserve,
    noEmit: true,
  };
}

const defaultAnalyzer = createAnalyzer();

export function clearCompilerCache(): void {
  defaultAnalyzer.clearCache();
}

export function createSingleFileAnalysis(
  fileName: string,
  code: string,
  tsConfigPath?: string,
): SingleFileAnalysis {
  return defaultAnalyzer.analyze(fileName, code, tsConfigPath);
}
