#!/usr/bin/env node
import type { CliRuntime } from "./commands";
import { runCli } from "./composition-root";
import type { FileSystemEntry, FileSystemPort } from "./domain/ports";

export { runCli, type CliRuntime, type FileSystemEntry, type FileSystemPort };

const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith("cli.mjs") ||
    process.argv[1].endsWith("cli.ts") ||
    process.argv[1].endsWith("polyph"));

if (isDirectExecution) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
