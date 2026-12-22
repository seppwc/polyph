import * as path from "node:path";
import * as ts from "typescript";

export interface SingleFileAnalysis {
  readonly program: ts.Program;
  readonly sourceFile: ts.SourceFile;
  readonly typeChecker: ts.TypeChecker;
}

export interface PolyphAnalyzer {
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

export function createAnalyzer(): PolyphAnalyzer {
  // Scope declaration & tsconfig caches to each analyzer instance (e.g. one per Vite server).
  const declarationSourceFileCache = new Map<string, ts.SourceFile>();
  const resolvedConfigCache = new Map<string, ts.CompilerOptions>();

  function loadCompilerOptions(
    fileName: string,
    tsConfigPath?: string,
  ): ts.CompilerOptions {
    const dir = path.dirname(path.resolve(fileName));
    const configPath =
      tsConfigPath ??
      ts.findConfigFile(dir, ts.sys.fileExists, "tsconfig.json");

    if (!configPath) {
      return DEFAULT_COMPILER_OPTIONS;
    }

    const cached = resolvedConfigCache.get(configPath);
    if (cached) {
      return cached;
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

    const options: ts.CompilerOptions = {
      ...DEFAULT_COMPILER_OPTIONS,
      ...parsed.options,
      jsx: ts.JsxEmit.Preserve,
      noEmit: true,
    };

    resolvedConfigCache.set(configPath, options);
    return options;
  }

  return {
    analyze(fileName, code, tsConfigPath) {
      const normalizedTarget = path.resolve(fileName);
      const compilerOptions = loadCompilerOptions(
        normalizedTarget,
        tsConfigPath,
      );
      const baseHost = ts.createCompilerHost(compilerOptions, true);

      const targetSourceFile = ts.createSourceFile(
        normalizedTarget,
        code,
        compilerOptions.target ?? ts.ScriptTarget.ES2022,
        true,
        ts.ScriptKind.TSX,
      );

      const host: ts.CompilerHost = {
        ...baseHost,
        fileExists(filePath) {
          if (path.resolve(filePath) === normalizedTarget) {
            return true;
          }
          return baseHost.fileExists(filePath);
        },
        readFile(filePath) {
          if (path.resolve(filePath) === normalizedTarget) {
            return code;
          }
          return baseHost.readFile(filePath);
        },
        getSourceFile(
          filePath,
          languageVersionOrOptions,
          onError,
          shouldCreate,
        ) {
          const resolved = path.resolve(filePath);
          if (resolved === normalizedTarget) {
            return targetSourceFile;
          }
          if (isCacheableDeclarationFile(resolved)) {
            const cached = declarationSourceFileCache.get(resolved);
            if (cached) {
              return cached;
            }
            const sf = baseHost.getSourceFile(
              filePath,
              languageVersionOrOptions,
              onError,
              shouldCreate,
            );
            if (sf) {
              declarationSourceFileCache.set(resolved, sf);
            }
            return sf;
          }
          return baseHost.getSourceFile(
            filePath,
            languageVersionOrOptions,
            onError,
            shouldCreate,
          );
        },
      };

      const program = ts.createProgram(
        [normalizedTarget],
        compilerOptions,
        host,
      );
      const sourceFile =
        program.getSourceFile(normalizedTarget) ?? targetSourceFile;
      const typeChecker = program.getTypeChecker();

      return {
        program,
        sourceFile,
        typeChecker,
      };
    },
    clearCache() {
      declarationSourceFileCache.clear();
      resolvedConfigCache.clear();
    },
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
