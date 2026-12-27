import * as fs from "node:fs";
import * as path from "node:path";

interface PackageManifest {
  readonly name?: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
}

interface InstalledPackage {
  readonly dir: string;
  readonly manifest: PackageManifest;
}

const POLYPH_PACKAGE = /^(polyph$|@polyph\/)/;

/** Names the installed packages that render with Solid, including nested ones. */
export function findSolidLibraries(rootDir: string): string[] {
  const project = findProject(path.resolve(rootDir));
  if (!project) return [];

  const libraries = new Set<string>();
  const visit = (parent: InstalledPackage, names: ReadonlyArray<string>) => {
    for (const name of names) {
      if (libraries.has(name) || POLYPH_PACKAGE.test(name)) continue;
      const installed = findInstalledPackage(parent.dir, name);
      if (!installed || !usesSolid(installed.manifest)) continue;
      libraries.add(name);
      visit(installed, Object.keys(installed.manifest.dependencies ?? {}));
    }
  };
  const { dependencies, devDependencies } = project.manifest;
  visit(project, Object.keys({ ...dependencies, ...devDependencies }));
  return [...libraries];
}

export function isInstalled(rootDir: string, name: string): boolean {
  return findInstalledPackage(path.resolve(rootDir), name) !== undefined;
}

function usesSolid({ dependencies, peerDependencies }: PackageManifest): boolean {
  return "solid-js" in { ...dependencies, ...peerDependencies };
}

function findProject(dir: string): InstalledPackage | undefined {
  return findUpwards(dir, (parent) => readPackage(parent));
}

function findInstalledPackage(
  fromDir: string,
  name: string,
): InstalledPackage | undefined {
  return findUpwards(fromDir, (parent) =>
    readPackage(path.join(parent, "node_modules", name)),
  );
}

function findUpwards(
  dir: string,
  read: (dir: string) => InstalledPackage | undefined,
): InstalledPackage | undefined {
  const found = read(dir);
  const parent = path.dirname(dir);
  return found || parent === dir ? found : findUpwards(parent, read);
}

function readPackage(dir: string): InstalledPackage | undefined {
  const file = path.join(dir, "package.json");
  if (!fs.existsSync(file)) return undefined;
  return {
    // Package managers link packages, and nested ones sit next to the real folder.
    dir: fs.realpathSync(dir),
    manifest: JSON.parse(fs.readFileSync(file, "utf8")) as PackageManifest,
  };
}
