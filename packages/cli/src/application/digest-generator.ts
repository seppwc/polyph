import * as path from "node:path";
import { extractStaticMetadata } from "@polyph/compiler";
import {
  POLYPH_UI_PRIMITIVES,
  type AppApiDigest,
  type AppComponentDigest,
  type AppRouteDigest,
  type PolyphDigest,
} from "../domain/digest";
import type { FileSystemPort, PackageInspectorPort } from "../domain/ports";
import { SourceFileCollector } from "./file-collector";

export interface GenerateDigestOptions {
  readonly targets?: ReadonlyArray<string>;
  readonly cwd?: string;
  readonly fs?: FileSystemPort;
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
    const sourceFiles = await new SourceFileCollector(fsPort).collectMany(
      targets,
    );

    const api: AppApiDigest[] = [];
    const routes: AppRouteDigest[] = [];
    const components: AppComponentDigest[] = [];

    for (const filePath of sourceFiles) {
      const code = await fsPort.readFile(filePath);
      if (
        !code.includes("query.") &&
        !code.includes("routes(") &&
        !code.includes("component(")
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
        components.push({
          name: comp.name,
          ...(comp.initial ? { initial: comp.initial } : {}),
          states: comp.states,
          props: comp.props,
          stores: comp.stores,
          file: relFile,
        });
      }
    }

    return {
      rootDir: cwd,
      packages,
      primitives: POLYPH_UI_PRIMITIVES,
      app: {
        api,
        routes,
        components,
      },
    };
  }
}
