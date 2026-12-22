#!/usr/bin/env node
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { checkCode } from "./core/compile";
import { formatDiagnostics, formatDiagnosticsJson } from "./core/format";
import { isPolyphFile, type PolyphDiagnostic } from "./core/types";

const IGNORED_DIRS = new Set(["node_modules", "dist", "build", ".git", ".next"]);

export interface CliRuntime {
  readonly stdout: (message: string) => void;
  readonly stderr: (message: string) => void;
  readonly cwd: () => string;
}

const DEFAULT_CLI_RUNTIME: CliRuntime = {
  stdout: (msg) => console.log(msg),
  stderr: (msg) => console.error(msg),
  cwd: () => process.cwd(),
};

async function collectPolyphFiles(targetPath: string): Promise<string[]> {
  const resolved = path.resolve(targetPath);
  const stat = await fs.stat(resolved);

  if (stat.isFile()) {
    return isPolyphFile(resolved) ? [resolved] : [];
  }

  const results: string[] = [];
  const entries = await fs.readdir(resolved, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        const nested = await collectPolyphFiles(
          path.join(resolved, entry.name),
        );
        results.push(...nested);
      }
    } else if (entry.isFile() && isPolyphFile(entry.name)) {
      results.push(path.join(resolved, entry.name));
    }
  }
  return results;
}

function getUsageText(): string {
  return `Usage:
  polyph check [paths...] [options]

Options:
  --json     Output diagnostics as JSON
  --strict   Treat warnings as errors
  -h, --help Show this help message`;
}

export async function runCli(
  argv: string[],
  runtime: CliRuntime = DEFAULT_CLI_RUNTIME,
): Promise<number> {
  const args = [...argv];
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    runtime.stdout(getUsageText());
    return 0;
  }

  const command = args[0];
  if (command !== "check") {
    runtime.stderr(`Unknown command: ${command}`);
    runtime.stdout(getUsageText());
    return 1;
  }

  let jsonOutput = false;
  let strict = false;
  const targets: string[] = [];

  for (const arg of args.slice(1)) {
    if (arg === "--json") {
      jsonOutput = true;
    } else if (arg === "--strict") {
      strict = true;
    } else if (arg.startsWith("-")) {
      runtime.stderr(`Unknown option: ${arg}`);
      return 1;
    } else {
      targets.push(arg);
    }
  }

  const searchPaths = targets.length > 0 ? targets : [runtime.cwd()];
  const filesSet = new Set<string>();

  for (const target of searchPaths) {
    const found = await collectPolyphFiles(target);
    for (const f of found) {
      filesSet.add(f);
    }
  }

  const files = Array.from(filesSet).sort();
  const allDiagnostics: PolyphDiagnostic[] = [];
  const sourceByFile: Record<string, string> = {};

  for (const file of files) {
    const code = await fs.readFile(file, "utf8");
    const result = checkCode(code, file, { strict });
    if (result.diagnostics.length > 0) {
      sourceByFile[result.file] = code;
      allDiagnostics.push(...result.diagnostics);
    }
  }

  if (jsonOutput) {
    runtime.stdout(formatDiagnosticsJson(allDiagnostics));
  } else if (allDiagnostics.length > 0) {
    runtime.stderr(formatDiagnostics(allDiagnostics, { sourceByFile }));
  } else {
    runtime.stdout(
      `polyph check: ${files.length} file${files.length === 1 ? "" : "s"} checked, 0 diagnostics.`,
    );
  }

  const hasErrors = allDiagnostics.some((d) => d.severity === "error");
  return hasErrors ? 1 : 0;
}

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
