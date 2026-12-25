import * as path from "node:path";
import { extractStaticMetadata } from "@polyph/compiler";
import {
  POLYPH_UI_PRIMITIVES,
  selectConcepts,
  type AppApiDigest,
  type AppComponentDigest,
  type AppRouteDigest,
  type AppSchemaDigest,
  type AppStoreDigest,
  type PolyphDigest,
} from "../domain/digest";
import type { FileSystemPort, PackageInspectorPort } from "../domain/ports";
import { SourceFileCollector } from "./file-collector";

export interface GenerateDigestOptions {
  readonly targets?: ReadonlyArray<string>;
  readonly cwd?: string;
  readonly fs?: FileSystemPort;
  /** Limits the digest to what this file, and the files it imports, define. */
  readonly forFile?: string;
}

export interface PolyphDigestGeneratorDeps {
  readonly fs: FileSystemPort;
  readonly createPackageInspector: (fs: FileSystemPort) => PackageInspectorPort;
}

export class PolyphDigestGenerator {
  constructor(private readonly deps: PolyphDigestGeneratorDeps) {}

  async generate(options: GenerateDigestOptions = {}): Promise<PolyphDigest> {
    const cwd = path.resolve(options.cwd ?? process.cwd());
    const fsPort = options.fs ?? this.deps.fs;
    const targets =
      options.targets && options.targets.length > 0
        ? options.targets.map((t) => path.resolve(cwd, t))
        : [cwd];

    const packages = await this.deps.createPackageInspector(fsPort).inspect(cwd);
    const allFiles = await new SourceFileCollector(fsPort).collectMany(targets);
    const focus =
      options.forFile === undefined
        ? undefined
        : await readFocus(path.resolve(cwd, options.forFile), fsPort);
    const sourceFiles = focus
      ? allFiles.filter((file) => focus.modules.has(stripExtension(file)))
      : allFiles;

    const api: AppApiDigest[] = [];
    const routes: AppRouteDigest[] = [];
    const components: AppComponentDigest[] = [];
    const schemas: AppSchemaDigest[] = [];
    const stores: AppStoreDigest[] = [];

    for (const filePath of sourceFiles) {
      const code = await fsPort.readFile(filePath);
      if (
        !code.includes("query.") &&
        !code.includes("routes(") &&
        !code.includes("component(") &&
        !code.includes("store(") &&
        !code.includes("t.")
      ) {
        continue;
      }

      const relFile = path.relative(cwd, filePath) || path.basename(filePath);
      const meta = extractStaticMetadata(code, filePath);

      for (const endpoint of meta.api) {
        api.push({
          name: endpoint.name,
          kind: endpoint.kind,
          ...(endpoint.args ? { args: endpoint.args } : {}),
          ...(endpoint.returns ? { returns: endpoint.returns } : {}),
          ...(endpoint.hasOptimistic ? { hasOptimistic: true } : {}),
          file: relFile,
        });
      }

      for (const routeEntry of meta.routes) {
        routes.push({
          name: routeEntry.name,
          pattern: routeEntry.pattern,
          hasGuard: routeEntry.hasGuard,
          ...(routeEntry.params ? { params: routeEntry.params } : {}),
          ...(routeEntry.search ? { search: routeEntry.search } : {}),
          ...(routeEntry.children ? { children: routeEntry.children } : {}),
          file: relFile,
        });
      }

      for (const comp of meta.components) {
        components.push({ ...comp, file: relFile });
      }
      for (const { name, source } of meta.schemas) {
        schemas.push({ name, source, file: relFile });
      }
      for (const { name, states } of meta.stores) {
        stores.push({ name, states, file: relFile });
      }
    }

    return {
      rootDir: cwd,
      packages,
      primitives: POLYPH_UI_PRIMITIVES,
      concepts: selectConcepts(focus?.code),
      app: {
        schemas,
        stores,
        api,
        routes,
        components,
      },
    };
  }
}

interface DigestFocus {
  readonly code: string;
  /** Paths, without extension, of the file and its relative imports. */
  readonly modules: ReadonlySet<string>;
}

const RELATIVE_IMPORT_RE = /\bfrom\s*["'](\.{1,2}\/[^"']+)["']/g;

async function readFocus(
  filePath: string,
  fs: FileSystemPort,
): Promise<DigestFocus> {
  const code = await fs.readFile(filePath);
  const modules = new Set([stripExtension(filePath)]);
  for (const [, specifier] of code.matchAll(RELATIVE_IMPORT_RE)) {
    const target = stripExtension(
      path.resolve(path.dirname(filePath), specifier!),
    );
    modules.add(target).add(path.join(target, "index"));
  }
  return { code, modules };
}

function stripExtension(filePath: string): string {
  return filePath.replace(/\.[jt]sx?$/, "");
}
