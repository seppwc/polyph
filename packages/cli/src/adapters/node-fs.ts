import * as fs from "node:fs/promises";
import * as path from "node:path";
import { isPolyphFile } from "@polyph/compiler";
import type { FileSystemEntry, FileSystemPort } from "../domain/ports";

export const IGNORED_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  ".git",
  ".next",
]);

export class NodeFileSystemPort implements FileSystemPort {
  stat(targetPath: string): Promise<{ isFile(): boolean }> {
    return fs.stat(targetPath);
  }

  readdir(targetPath: string): Promise<ReadonlyArray<FileSystemEntry>> {
    return fs.readdir(targetPath, { withFileTypes: true });
  }

  readFile(filePath: string): Promise<string> {
    return fs.readFile(filePath, "utf8");
  }

  async writeFile(filePath: string, content: string): Promise<void> {
    await fs.writeFile(filePath, content, "utf8");
  }

  async mkdir(
    dirPath: string,
    options?: { recursive?: boolean },
  ): Promise<void> {
    await fs.mkdir(dirPath, options);
  }
}

export const DEFAULT_FS_PORT: FileSystemPort = new NodeFileSystemPort();

export class PolyphFileCollector {
  constructor(private readonly fsPort: FileSystemPort = DEFAULT_FS_PORT) {}

  async collect(targetPath: string): Promise<string[]> {
    const resolved = path.resolve(targetPath);
    const stat = await this.fsPort.stat(resolved);

    if (stat.isFile()) {
      return isPolyphFile(resolved) ? [resolved] : [];
    }

    const results: string[] = [];
    const entries = await this.fsPort.readdir(resolved);
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          const nested = await this.collect(path.join(resolved, entry.name));
          results.push(...nested);
        }
      } else if (entry.isFile() && isPolyphFile(entry.name)) {
        results.push(path.join(resolved, entry.name));
      }
    }
    return results;
  }

  async collectMany(targets: ReadonlyArray<string>): Promise<string[]> {
    const filesSet = new Set<string>();
    for (const target of targets) {
      const found = await this.collect(target);
      for (const f of found) {
        filesSet.add(f);
      }
    }
    return Array.from(filesSet).sort();
  }
}

export function collectPolyphFiles(
  targetPath: string,
  fsPort: FileSystemPort = DEFAULT_FS_PORT,
): Promise<string[]> {
  return new PolyphFileCollector(fsPort).collect(targetPath);
}

function isTypeScriptSourceFile(filePath: string): boolean {
  return (
    (filePath.endsWith(".ts") || filePath.endsWith(".tsx")) &&
    !filePath.endsWith(".d.ts")
  );
}

export class SourceFileCollector {
  constructor(private readonly fsPort: FileSystemPort = DEFAULT_FS_PORT) {}

  async collect(targetPath: string): Promise<string[]> {
    const resolved = path.resolve(targetPath);
    const stat = await this.fsPort.stat(resolved);

    if (stat.isFile()) {
      return isTypeScriptSourceFile(resolved) ? [resolved] : [];
    }

    const results: string[] = [];
    const entries = await this.fsPort.readdir(resolved);
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          const nested = await this.collect(path.join(resolved, entry.name));
          results.push(...nested);
        }
      } else if (entry.isFile() && isTypeScriptSourceFile(entry.name)) {
        results.push(path.join(resolved, entry.name));
      }
    }
    return results;
  }

  async collectMany(targets: ReadonlyArray<string>): Promise<string[]> {
    const filesSet = new Set<string>();
    for (const target of targets) {
      const found = await this.collect(target);
      for (const f of found) {
        filesSet.add(f);
      }
    }
    return Array.from(filesSet).sort();
  }
}
