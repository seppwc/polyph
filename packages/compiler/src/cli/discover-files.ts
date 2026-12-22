import * as fs from "node:fs/promises";
import * as path from "node:path";
import { isPolyphFile } from "../core/types";

export const IGNORED_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  ".git",
  ".next",
]);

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

export const DEFAULT_FS_PORT: FileSystemPort = {
  stat: (targetPath) => fs.stat(targetPath),
  readdir: (targetPath) => fs.readdir(targetPath, { withFileTypes: true }),
  readFile: (filePath) => fs.readFile(filePath, "utf8"),
};

export async function collectPolyphFiles(
  targetPath: string,
  fsPort: FileSystemPort,
): Promise<string[]> {
  const resolved = path.resolve(targetPath);
  const stat = await fsPort.stat(resolved);

  if (stat.isFile()) {
    return isPolyphFile(resolved) ? [resolved] : [];
  }

  const results: string[] = [];
  const entries = await fsPort.readdir(resolved);
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        const nested = await collectPolyphFiles(
          path.join(resolved, entry.name),
          fsPort,
        );
        results.push(...nested);
      }
    } else if (entry.isFile() && isPolyphFile(entry.name)) {
      results.push(path.join(resolved, entry.name));
    }
  }
  return results;
}
