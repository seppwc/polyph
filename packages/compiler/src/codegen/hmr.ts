import * as ts from "typescript";

export const VIRTUAL_HMR_ID = "virtual:polyph-hmr";

interface ExportedComponent {
  readonly name: string;
  readonly initializer: ts.CallExpression;
}

function findExportedComponents(
  sourceFile: ts.SourceFile,
): ReadonlyArray<ExportedComponent> {
  return sourceFile.statements.flatMap((statement) => {
    if (
      !ts.isVariableStatement(statement) ||
      !statement.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)
    ) {
      return [];
    }
    return statement.declarationList.declarations.flatMap(
      ({ name, initializer }) =>
        ts.isIdentifier(name) &&
        initializer &&
        ts.isCallExpression(initializer) &&
        ts.isIdentifier(initializer.expression) &&
        initializer.expression.text === "component"
          ? [{ name: name.text, initializer }]
          : [],
    );
  });
}

/**
 * Registers each exported component for hot replacement. Components are wrapped
 * where they are declared, so later module-level code can still use them.
 */
export function wrapComponentsForHmr(code: string, filePath: string): string {
  const sourceFile = ts.createSourceFile(
    filePath,
    code,
    ts.ScriptTarget.ESNext,
    false,
    ts.ScriptKind.JS,
  );
  const components = findExportedComponents(sourceFile);
  if (components.length === 0) {
    return code;
  }

  const moduleId = JSON.stringify(filePath);
  let wrapped = "";
  let position = 0;
  for (const { name, initializer } of components) {
    const start = initializer.getStart(sourceFile);
    wrapped +=
      `${code.slice(position, start)}__polyph_hmr_reg(${moduleId}, ${JSON.stringify(name)}, ` +
      `${code.slice(start, initializer.end)})`;
    position = initializer.end;
  }

  return (
    `${wrapped}${code.slice(position)}\n` +
    `import { registerComponent as __polyph_hmr_reg } from "${VIRTUAL_HMR_ID}";\n` +
    `if (import.meta.hot) {\n` +
    `  import.meta.hot.accept();\n` +
    `}\n`
  );
}
