import { transformAsync } from "@babel/core";
import presetTypeScript from "@babel/preset-typescript";
import jsxDomExpressions from "babel-plugin-jsx-dom-expressions";
import type { RawSourceMap } from "../core/types";
import { removeExamplesPlugin } from "./remove-examples";
import { reactiveViewPlugin } from "./reactive-view";

export interface CodegenOptions {
  readonly domModuleName?: string;
  readonly sourceMap?: boolean;
  readonly removeExamples?: boolean;
}

export interface CodegenResult {
  readonly code: string;
  readonly map: RawSourceMap | null;
}

export async function transformTsxToDom(
  code: string,
  fileName: string,
  options?: CodegenOptions,
): Promise<CodegenResult> {
  const enableSourceMap = options?.sourceMap !== false;
  const domModuleName = options?.domModuleName ?? "polyph/dom";

  const transformed = await transformAsync(code, {
    filename: fileName,
    babelrc: false,
    configFile: false,
    presets: [[presetTypeScript, { isTSX: true, allExtensions: true }]],
    plugins: [
      ...(options?.removeExamples ? [removeExamplesPlugin] : []),
      [reactiveViewPlugin, { moduleName: domModuleName }],
      [
        jsxDomExpressions,
        {
          moduleName: domModuleName,
          generate: "dom",
        },
      ],
    ],
    sourceMaps: enableSourceMap,
    sourceFileName: fileName,
  });

  if (!transformed || typeof transformed.code !== "string") {
    throw new Error(`Failed to transform ${fileName} to DOM output`);
  }

  let map: RawSourceMap | null = transformed.map ?? null;
  if (map && enableSourceMap) {
    map = {
      ...map,
      sources: [fileName],
      sourcesContent:
        map.sourcesContent && map.sourcesContent.length > 0
          ? map.sourcesContent
          : [code],
    };
  }

  return {
    code: transformed.code,
    map,
  };
}
