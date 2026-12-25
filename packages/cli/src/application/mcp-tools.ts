import * as path from "node:path";
import {
  explainDiagnostic,
  formatDiagnosticExplanation,
  formatDiagnosticsJson,
} from "@polyph/compiler";
import { DigestFormatter } from "../domain/digest";
import type { AppInspectorPort, FileSystemPort } from "../domain/ports";
import type { PolyphDigestGenerator } from "./digest-generator";
import type { McpTool } from "./mcp-server";
import type { PolyphTestRunner } from "./polyph-test-runner";
import { ProjectChecker } from "./project-checker";

const DEFAULT_DEV_SERVER = "http://localhost:5173";

type ToolArguments = Readonly<Record<string, unknown>>;

const PATHS_SCHEMA = {
  type: "array",
  items: { type: "string" },
  description: "Files or folders, relative to the project. Defaults to all.",
} as const;

export interface McpToolDeps {
  readonly fs: FileSystemPort;
  readonly cwd: string;
  readonly testRunner: PolyphTestRunner;
  readonly digestGenerator: PolyphDigestGenerator;
  readonly appInspector: AppInspectorPort;
}

export function createMcpTools({
  fs,
  cwd,
  testRunner,
  digestGenerator,
  appInspector,
}: McpToolDeps): McpTool[] {
  const getPaths = (args: ToolArguments): string[] => {
    const paths = readPaths(args);
    return paths.length > 0
      ? paths.map((target) => path.resolve(cwd, target))
      : [cwd];
  };

  return [
    {
      name: "polyph_check",
      description:
        "Checks *.polyph.tsx files and returns diagnostics as JSON. With fix, first writes the safe fixes to the files.",
      inputSchema: toObjectSchema({
        paths: PATHS_SCHEMA,
        fix: { type: "boolean", description: "Write safe fixes to the files." },
      }),
      async run(args) {
        const { diagnostics, fileCount, fixedCount } = await new ProjectChecker(
          fs,
        ).check({ paths: getPaths(args), strict: true, fix: args.fix === true });
        return `${fileCount} files checked, ${fixedCount} problems fixed.\n${formatDiagnosticsJson(diagnostics)}`;
      },
    },
    {
      name: "polyph_test",
      description:
        "Runs component examples and contracts. Returns failures, uncovered transitions and drafted examples as JSON.",
      inputSchema: toObjectSchema({ paths: PATHS_SCHEMA }),
      async run(args) {
        const report = await testRunner.run({
          targets: getPaths(args),
          cwd,
          fs,
          suggest: true,
        });
        const failures = report.results.filter(
          ({ status }) => status === "fail",
        );
        return JSON.stringify({ ...report, results: failures }, null, 2);
      },
    },
    {
      name: "polyph_digest",
      description:
        "Describes the Polyph API with examples, and the app's components, endpoints, stores and routes. Pass a file to limit it to what that file uses.",
      inputSchema: toObjectSchema({
        file: { type: "string", description: "A file about to be edited." },
      }),
      async run({ file }) {
        const digest = await digestGenerator.generate({
          cwd,
          fs,
          ...(typeof file === "string" ? { forFile: file } : {}),
        });
        return new DigestFormatter().formatMarkdown(digest);
      },
    },
    {
      name: "polyph_explain",
      description: "Explains a POLYPH code, with code that fixes it.",
      inputSchema: toObjectSchema(
        { code: { type: "string", description: "For example POLYPH420." } },
        ["code"],
      ),
      async run({ code }) {
        const entry = explainDiagnostic(String(code));
        if (!entry) throw new Error(`Unknown code: ${String(code)}`);
        return formatDiagnosticExplanation(entry);
      },
    },
    {
      name: "polyph_app",
      description:
        "Reads the app open in the browser through its dev server: state, ctx, accessibility tree, queries, stores and route.",
      inputSchema: toObjectSchema({
        url: {
          type: "string",
          description: `Dev server on this machine. Defaults to ${DEFAULT_DEV_SERVER}.`,
        },
      }),
      run: ({ url }) =>
        appInspector.inspect(
          typeof url === "string" ? url : DEFAULT_DEV_SERVER,
        ),
    },
  ];
}

function toObjectSchema(
  properties: Readonly<Record<string, unknown>>,
  required: ReadonlyArray<string> = [],
): Readonly<Record<string, unknown>> {
  return { type: "object", properties, required, additionalProperties: false };
}

function readPaths({ paths }: ToolArguments): string[] {
  if (paths === undefined) return [];
  if (
    !Array.isArray(paths) ||
    !paths.every((entry): entry is string => typeof entry === "string")
  ) {
    throw new Error("paths must be a list of strings");
  }
  return paths;
}
