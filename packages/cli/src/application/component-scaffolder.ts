import * as path from "node:path";
import type { FileSystemPort } from "../domain/ports";
import {
  buildComponentScaffold,
  parseComponentTarget,
} from "../domain/scaffold";

export interface ScaffoldComponentOptions {
  readonly nameOrPath: string;
  readonly dir?: string;
  readonly force?: boolean;
  readonly cwd?: string;
  readonly fs?: FileSystemPort;
}

export interface ScaffoldComponentResult {
  readonly componentName: string;
  readonly filePath: string;
  readonly relativeFilePath: string;
}

export class FileAlreadyExistsError extends Error {
  constructor(filePath: string) {
    super(`File already exists: ${filePath} (use --force to overwrite)`);
    this.name = "FileAlreadyExistsError";
  }
}

export class ComponentScaffolder {
  constructor(private readonly defaultFs: FileSystemPort) {}

  async scaffold(
    options: ScaffoldComponentOptions,
  ): Promise<ScaffoldComponentResult> {
    const cwd = path.resolve(options.cwd ?? process.cwd());
    const fsPort = options.fs ?? this.defaultFs;
    const parsed = parseComponentTarget(options.nameOrPath, options.dir);
    const absPath = path.resolve(cwd, parsed.relativeFilePath);

    if (!options.force && (await this.fileExists(fsPort, absPath))) {
      throw new FileAlreadyExistsError(absPath);
    }

    await fsPort.mkdir(path.dirname(absPath), { recursive: true });
    await fsPort.writeFile(
      absPath,
      buildComponentScaffold(parsed.componentName),
    );

    return {
      componentName: parsed.componentName,
      filePath: absPath,
      relativeFilePath:
        path.relative(cwd, absPath) || path.basename(absPath),
    };
  }

  private async fileExists(
    fsPort: FileSystemPort,
    targetPath: string,
  ): Promise<boolean> {
    try {
      await fsPort.stat(targetPath);
      return true;
    } catch {
      return false;
    }
  }
}
