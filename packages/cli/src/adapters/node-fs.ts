import * as fs from "node:fs/promises";
import type { FileSystemEntry, FileSystemPort } from "../domain/ports";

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
