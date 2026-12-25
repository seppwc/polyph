import * as ts from "typescript";
import {
  findComponentView,
  isEachRow,
  readsLiveValue,
  type ViewFunction,
} from "../ast/live-values";
import type { DiagnosticContext, DiagnosticRule } from "./types";

const RUNS_ONCE =
  "view runs once. The compiler keeps const values, returned conditions and early returns live, but not this.";

/** Reports live reads that `reactive-view.ts` in codegen cannot keep live. */
export const viewReactivityRule: DiagnosticRule = {
  id: "POLYPH420",
  visit(node, ctx) {
    const view = findComponentView(node);
    if (view) checkFunction(view, ctx);
    if (ts.isFunctionLike(node) && isEachRow(node)) {
      checkFunction(node as ViewFunction, ctx);
    }
  },
};

function checkFunction(fn: ViewFunction, ctx: DiagnosticContext): void {
  const parameter = fn.parameters[0];
  if (parameter && hasRestElement(parameter.name)) {
    reportStale(parameter, ctx, {
      message: "Values collected with ...rest in view never update.",
      description: "Name each value you need instead of using ...rest.",
      replacement: "({ ctx, state, send }) => ...",
    });
  }
  if (fn.body && ts.isBlock(fn.body)) {
    checkStatements(fn.body.statements, ctx);
  }
}

function checkStatements(
  statements: ReadonlyArray<ts.Statement>,
  ctx: DiagnosticContext,
): void {
  for (const [index, statement] of statements.entries()) {
    if (ts.isVariableStatement(statement)) {
      checkDeclarations(statement.declarationList, ctx);
    } else if (ts.isIfStatement(statement)) {
      checkIf(statement, statements.slice(index + 1), ctx);
    } else if (
      (ts.isSwitchStatement(statement) || ts.isForOfStatement(statement)) &&
      readsLiveValue(statement.expression, ctx.typeChecker)
    ) {
      const keyword = ts.isSwitchStatement(statement) ? "switch" : "for";
      reportStale(statement, ctx, {
        message: `This "${keyword}" in view runs once and never updates.`,
        description:
          keyword === "switch"
            ? "Use a conditional expression in the returned JSX."
            : "Derive the list in a const and render it with <Each>.",
        replacement:
          keyword === "switch"
            ? 'state === "loading" ? <Loading /> : <Ready />'
            : "const visible = ctx.items.filter((item) => ...);",
      });
    } else if (
      ts.isExpressionStatement(statement) &&
      ts.isBinaryExpression(statement.expression) &&
      statement.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(statement.expression.left) &&
      readsLiveValue(statement.expression.right, ctx.typeChecker)
    ) {
      reportStaleVariable(statement, statement.expression.left.text, ctx);
    }
  }
}

function checkDeclarations(
  list: ts.VariableDeclarationList,
  ctx: DiagnosticContext,
): void {
  const isConst = (list.flags & ts.NodeFlags.Const) !== 0;
  for (const declaration of list.declarations) {
    if (
      !declaration.initializer ||
      !readsLiveValue(declaration.initializer, ctx.typeChecker)
    ) {
      continue;
    }
    if (!isConst) {
      reportStaleVariable(
        declaration,
        declaration.name.getText(ctx.sourceFile),
        ctx,
      );
    } else if (hasRestElement(declaration.name)) {
      reportStale(declaration, ctx, {
        message: "Values collected with ...rest in view never update.",
        description: "Name each value you need instead of using ...rest.",
        replacement: "const { first, second } = ctx;",
      });
    }
  }
}

function checkIf(
  statement: ts.IfStatement,
  following: ReadonlyArray<ts.Statement>,
  ctx: DiagnosticContext,
): void {
  const branches = [statement.thenStatement, statement.elseStatement].flatMap(
    (branch) => (branch ? [toStatements(branch)] : []),
  );
  const isLive = readsLiveValue(statement.expression, ctx.typeChecker);
  const isEarlyReturn =
    branches.every(endsWithReturn) &&
    !following.some(ts.isFunctionDeclaration);

  if (isLive && !isEarlyReturn) {
    reportStale(statement, ctx, {
      message: 'This "if" in view runs once and never updates.',
      description:
        "Return from every branch, or use a conditional expression in a const or in JSX.",
      replacement: 'const label = state === "saving" ? "Saving..." : "Save";',
    });
    return;
  }
  for (const branch of branches) checkStatements(branch, ctx);
}

function reportStaleVariable(
  node: ts.Node,
  name: string,
  ctx: DiagnosticContext,
): void {
  reportStale(node, ctx, {
    message: `"${name}" is set once in view and never updates.`,
    description: `Compute "${name}" in a single const.`,
    replacement: `const ${name} = ...;`,
  });
}

function reportStale(
  node: ts.Node,
  ctx: DiagnosticContext,
  report: {
    readonly message: string;
    readonly description: string;
    readonly replacement: string;
  },
): void {
  ctx.report(node, {
    code: "POLYPH420",
    severity: "error",
    message: report.message,
    why: RUNS_ONCE,
    fix: {
      kind: "hint",
      description: report.description,
      replacement: report.replacement,
      target: node.getText(ctx.sourceFile),
    },
  });
}

function hasRestElement(name: ts.BindingName): boolean {
  if (ts.isIdentifier(name)) return false;
  return name.elements.some(
    (element) =>
      ts.isBindingElement(element) &&
      (element.dotDotDotToken !== undefined || hasRestElement(element.name)),
  );
}

function toStatements(statement: ts.Statement): ReadonlyArray<ts.Statement> {
  return ts.isBlock(statement) ? statement.statements : [statement];
}

function endsWithReturn(statements: ReadonlyArray<ts.Statement>): boolean {
  const last = statements.at(-1);
  if (last && ts.isIfStatement(last)) {
    return (
      last.elseStatement !== undefined &&
      endsWithReturn(toStatements(last.thenStatement)) &&
      endsWithReturn(toStatements(last.elseStatement))
    );
  }
  return last !== undefined && ts.isReturnStatement(last);
}
