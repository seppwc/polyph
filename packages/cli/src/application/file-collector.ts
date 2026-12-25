import * as path from "node:path";
import { isPolyphFile } from "@polyph/compiler";
import type { FileSystemPort } from "../domain/ports";

export const IGNORED_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  ".git",
  ".next",
]);

abstract class FileCollector {
  constructor(private readonly fsPort: FileSystemPort) {}

  protected abstract accepts(filePath: string): boolean;

  async collect(targetPath: string): Promise<string[]> {
    const resolved = path.resolve(targetPath);
    const stat = await this.fsPort.stat(resolved);

    if (stat.isFile()) {
      return this.accepts(resolved) ? [resolved] : [];
    }

    const results: string[] = [];
    const entries = await this.fsPort.readdir(resolved);
    for (const entry of entries) {
      const entryPath = path.join(resolved, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          results.push(...(await this.collect(entryPath)));
        }
      } else if (entry.isFile() && this.accepts(entryPath)) {
        results.push(entryPath);
      }
    }
    return results;
  }

  async collectMany(targets: ReadonlyArray<string>): Promise<string[]> {
    const files = new Set<string>();
    for (const target of targets) {
      for (const file of await this.collect(target)) {
        files.add(file);
      }
    }
    return Array.from(files).sort();
  }
}

/** Finds `*.polyph.tsx` files. */
export class PolyphFileCollector extends FileCollector {
  protected accepts(filePath: string): boolean {
    return isPolyphFile(filePath);
  }
}

/** Finds TypeScript source files, leaving out declaration files. */
export class SourceFileCollector extends FileCollector {
  protected accepts(filePath: string): boolean {
    return /\.tsx?$/.test(filePath) && !filePath.endsWith(".d.ts");
  }
}
