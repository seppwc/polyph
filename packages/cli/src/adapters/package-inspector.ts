import { createRequire } from "node:module";
import * as path from "node:path";
import * as ts from "typescript";
import type { PackageApiDigest } from "../domain/digest";
import type { FileSystemPort } from "../domain/ports";
import { DEFAULT_FS_PORT } from "./node-fs";

const CORE_PACKAGE_NAME = "polyph";
const POLYPH_SCOPE = "@polyph";
const FALLBACK_PACKAGES = [
  "polyph",
  "@polyph/schema",
  "@polyph/machine",
  "@polyph/query",
  "@polyph/router",
  "@polyph/compiler",
  "@polyph/cli",
] as const;

interface RawPackageJson {
  readonly name?: string;
  readonly version?: string;
  readonly types?: string;
  readonly typings?: string;
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
  readonly peerDependencies?: Record<string, string>;
  readonly exports?: Record<string, unknown>;
}

function isPolyphPackageName(name: string): boolean {
  return name === CORE_PACKAGE_NAME || name.startsWith(`${POLYPH_SCOPE}/`);
}

function resolveDtsRelativePath(pkgJson: RawPackageJson): string | undefined {
  const dotExport = pkgJson.exports?.["."];
  if (dotExport && typeof dotExport === "object") {
    const record = dotExport as Record<string, unknown>;
    if (typeof record.types === "string") {
      return record.types;
    }
    const importEntry = record.import;
    if (importEntry && typeof importEntry === "object") {
      const importTypes = (importEntry as Record<string, unknown>).types;
      if (typeof importTypes === "string") {
        return importTypes;
      }
    }
  }
  if (typeof pkgJson.types === "string") {
    return pkgJson.types;
  }
  if (typeof pkgJson.typings === "string") {
    return pkgJson.typings;
  }
  return undefined;
}

function hasExportModifier(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  const mods = ts.getModifiers(node);
  return Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

export function extractValueExportsFromDts(dtsCode: string): string[] {
  const sf = ts.createSourceFile(
    "index.d.ts",
    dtsCode,
    ts.ScriptTarget.ES2022,
    false,
    ts.ScriptKind.TS,
  );
  const exportsSet = new Set<string>();

  for (const stmt of sf.statements) {
    if (ts.isExportDeclaration(stmt)) {
      if (stmt.isTypeOnly || !stmt.exportClause) continue;
      if (ts.isNamedExports(stmt.exportClause)) {
        for (const spec of stmt.exportClause.elements) {
          if (!spec.isTypeOnly) {
            exportsSet.add(spec.name.text);
          }
        }
      }
      continue;
    }

    if (
      (ts.isFunctionDeclaration(stmt) || ts.isClassDeclaration(stmt)) &&
      hasExportModifier(stmt) &&
      stmt.name
    ) {
      exportsSet.add(stmt.name.text);
      continue;
    }

    if (ts.isVariableStatement(stmt) && hasExportModifier(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          exportsSet.add(decl.name.text);
        }
      }
    }
  }

  return Array.from(exportsSet).sort();
}

export class PackageInspector {
  constructor(private readonly fsPort: FileSystemPort = DEFAULT_FS_PORT) {}

  async inspect(rootDir: string): Promise<PackageApiDigest[]> {
    const resolvedRoot = path.resolve(rootDir);
    const declared = await this.readDeclaredPackages(resolvedRoot);
    const installedDirs = await this.discoverNodeModulesPackages(resolvedRoot);

    if (installedDirs.size === 0) {
      const candidates =
        declared.size > 0 ? Array.from(declared.keys()) : [...FALLBACK_PACKAGES];
      await this.resolveViaNodeModuleLoader(candidates, installedDirs);
    }

    const results: PackageApiDigest[] = [];
    const seen = new Set<string>();

    for (const [pkgName, pkgDir] of installedDirs.entries()) {
      const digest = await this.inspectPackageDir(pkgName, pkgDir);
      if (digest) {
        results.push(digest);
        seen.add(pkgName);
      }
    }

    for (const [pkgName, versionRange] of declared.entries()) {
      if (!seen.has(pkgName)) {
        results.push({
          name: pkgName,
          version: versionRange,
          exports: [],
          source: "declared",
        });
      }
    }

    return results.sort((a, b) => {
      if (a.name === CORE_PACKAGE_NAME) return -1;
      if (b.name === CORE_PACKAGE_NAME) return 1;
      return a.name.localeCompare(b.name);
    });
  }

  private async readJsonSafe(
    filePath: string,
  ): Promise<RawPackageJson | undefined> {
    try {
      const content = await this.fsPort.readFile(filePath);
      return JSON.parse(content) as RawPackageJson;
    } catch {
      return undefined;
    }
  }

  private async readDeclaredPackages(
    rootDir: string,
  ): Promise<Map<string, string>> {
    const declared = new Map<string, string>();
    const pkgJson = await this.readJsonSafe(path.join(rootDir, "package.json"));
    if (!pkgJson) return declared;

    const groups = [
      pkgJson.dependencies,
      pkgJson.devDependencies,
      pkgJson.peerDependencies,
    ];
    for (const group of groups) {
      if (!group) continue;
      for (const [name, version] of Object.entries(group)) {
        if (isPolyphPackageName(name) && !declared.has(name)) {
          declared.set(name, version);
        }
      }
    }
    return declared;
  }

  private async discoverNodeModulesPackages(
    startDir: string,
  ): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    let current = startDir;

    while (true) {
      const nodeModulesDir = path.join(current, "node_modules");
      await this.scanNodeModulesDir(nodeModulesDir, found);

      const parent = path.dirname(current);
      if (parent === current) break;
      current = parent;
    }

    return found;
  }

  private async scanNodeModulesDir(
    nodeModulesDir: string,
    found: Map<string, string>,
  ): Promise<void> {
    if (!found.has(CORE_PACKAGE_NAME)) {
      const coreDir = path.join(nodeModulesDir, CORE_PACKAGE_NAME);
      const corePkg = await this.readJsonSafe(path.join(coreDir, "package.json"));
      if (corePkg?.name === CORE_PACKAGE_NAME) {
        found.set(CORE_PACKAGE_NAME, coreDir);
      }
    }

    const scopeDir = path.join(nodeModulesDir, POLYPH_SCOPE);
    try {
      const entries = await this.fsPort.readdir(scopeDir);
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const pkgName = `${POLYPH_SCOPE}/${entry.name}`;
        if (found.has(pkgName)) continue;
        const pkgDir = path.join(scopeDir, entry.name);
        const pkgJson = await this.readJsonSafe(path.join(pkgDir, "package.json"));
        if (pkgJson?.name === pkgName) {
          found.set(pkgName, pkgDir);
        }
      }
    } catch {
      // No @polyph scope in this node_modules directory
    }
  }

  private async resolveViaNodeModuleLoader(
    packageNames: ReadonlyArray<string>,
    found: Map<string, string>,
  ): Promise<void> {
    const req = createRequire(import.meta.url);
    for (const pkgName of packageNames) {
      if (found.has(pkgName)) continue;
      try {
        const entryPath = req.resolve(pkgName);
        let dir = path.dirname(entryPath);
        while (true) {
          const pkgJson = await this.readJsonSafe(path.join(dir, "package.json"));
          if (pkgJson?.name === pkgName) {
            found.set(pkgName, dir);
            break;
          }
          const parent = path.dirname(dir);
          if (parent === dir) break;
          dir = parent;
        }
      } catch {
        // Package not resolvable from CLI context
      }
    }
  }

  private async inspectPackageDir(
    pkgName: string,
    pkgDir: string,
  ): Promise<PackageApiDigest | undefined> {
    const pkgJson = await this.readJsonSafe(path.join(pkgDir, "package.json"));
    if (!pkgJson || typeof pkgJson.version !== "string") {
      return undefined;
    }

    const dtsRel = resolveDtsRelativePath(pkgJson) ?? "dist/index.d.ts";
    const dtsPath = path.resolve(pkgDir, dtsRel);
    let exportsList: string[] = [];
    try {
      const dtsCode = await this.fsPort.readFile(dtsPath);
      exportsList = extractValueExportsFromDts(dtsCode);
    } catch {
      // Package may not have built .d.ts files
    }

    return {
      name: pkgName,
      version: pkgJson.version,
      exports: exportsList,
      source: "installed",
    };
  }
}
