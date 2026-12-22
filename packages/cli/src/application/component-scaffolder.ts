import * as path from "node:path";
import { DEFAULT_FS_PORT } from "../adapters/node-fs";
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
  async scaffold(
    options: ScaffoldComponentOptions,
  ): Promise<ScaffoldComponentResult> {
    const cwd = path.resolve(options.cwd ?? process.cwd());
    const fsPort = options.fs ?? DEFAULT_FS_PORT;
    const parsed = parseComponentTarget(options.nameOrPath, options.dir);
    const absPath = path.resolve(cwd, parsed.relativeFilePath);

    if (!options.force && (await this.fileExists(fsPort, absPath))) {
      throw new FileAlreadyExistsError(absPath);
    }

    const writeFile =
      fsPort.writeFile?.bind(fsPort) ??
      DEFAULT_FS_PORT.writeFile!.bind(DEFAULT_FS_PORT);
    const mkdir =
      fsPort.mkdir?.bind(fsPort) ??
      DEFAULT_FS_PORT.mkdir!.bind(DEFAULT_FS_PORT);

    await mkdir(path.dirname(absPath), { recursive: true });
    await writeFile(absPath, buildComponentScaffold(parsed.componentName));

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
