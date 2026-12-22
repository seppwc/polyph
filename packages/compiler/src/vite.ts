import type { Plugin } from "vite";
import { createAnalyzer } from "./analysis/program";
import { compileCode } from "./core/compile";
import { formatDiagnostic } from "./core/format";
import { isPolyphFile, PolyphCompileError } from "./core/types";

export interface PolyphViteOptions {
  readonly include?: RegExp | ((id: string) => boolean);
  readonly exclude?: RegExp | ((id: string) => boolean);
  readonly domModuleName?: string;
  readonly strict?: boolean;
  readonly failOnError?: boolean;
  readonly tsConfigPath?: string;
}

function matchesFilter(
  filter: RegExp | ((id: string) => boolean) | undefined,
  id: string,
): boolean {
  if (!filter) return false;
  if (typeof filter === "function") return filter(id);
  return filter.test(id);
}

export function polyph(options: PolyphViteOptions = {}): Plugin {
  const include = options.include ?? isPolyphFile;
  const exclude = options.exclude ?? /\/node_modules\//;
  const analyzer = createAnalyzer();

  return {
    name: "polyph",
    enforce: "pre",
    async transform(code, id) {
      const [filePath] = id.split("?");
      if (!filePath) return null;
      if (matchesFilter(exclude, filePath)) return null;
      if (!matchesFilter(include, filePath)) return null;

      try {
        const result = await compileCode(code, filePath, {
          analyzer,
          domModuleName: options.domModuleName,
          strict: options.strict,
          failOnError: options.failOnError,
          tsConfigPath: options.tsConfigPath,
          sourceMap: true,
        });

        for (const diagnostic of result.diagnostics) {
          if (diagnostic.severity === "warning") {
            this.warn(formatDiagnostic(diagnostic));
          }
        }

        return {
          code: result.code,
          map: result.map ?? undefined,
        };
      } catch (err) {
        if (err instanceof PolyphCompileError) {
          const first = err.diagnostics[0];
          if (first) {
            this.error(err.message, {
              line: first.span.line,
              column: first.span.column - 1,
            });
          } else {
            this.error(err.message);
          }
        }
        throw err;
      }
    },
  };
}

export const polyphPlugin = polyph;
export default polyph;
