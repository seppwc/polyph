declare module "@babel/core" {
  import type { RawSourceMap } from "../core/types";

  export interface BabelFileResult {
    code?: string | null;
    map?: RawSourceMap | null;
  }

  export interface TransformOptions {
    filename?: string;
    presets?: unknown[];
    plugins?: unknown[];
    sourceMaps?: boolean | "inline" | "both";
    sourceFileName?: string;
    babelrc?: boolean;
    configFile?: boolean;
  }

  export function transformAsync(
    code: string,
    opts?: TransformOptions,
  ): Promise<BabelFileResult | null>;
}

declare module "@babel/preset-typescript" {
  const presetTypeScript: unknown;
  export default presetTypeScript;
}

declare module "babel-plugin-jsx-dom-expressions" {
  const jsxDomExpressions: unknown;
  export default jsxDomExpressions;
}
